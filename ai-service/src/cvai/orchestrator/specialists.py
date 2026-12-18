"""Specialist nodes: one agent call each, with the same failure rules.

A specialist node receives a `Task` and returns `Results`. It never raises for
an agent's failure: one agent failing must not lose what the others produced,
so the failure becomes an outcome that later stages read.
"""

from __future__ import annotations

import base64
import binascii
import logging
import re
from collections.abc import Callable
from typing import Any, TypeVar

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime

from cvai.agents.critic import check, strip
from cvai.agents.resume import analyze_resume
from cvai.agents.writer import draft_from_resume, draft_to_resume, facts_from_interview, facts_from_resume
from cvai.capabilities import REGISTRY, Agent, Capability
from cvai.contracts.interview import ConfirmedCompetency, InterviewAnswer
from cvai.contracts.job import StructuredJob
from cvai.contracts.writing import CriticIssue, CriticReport, DraftResume, Fact, WrittenResume
from cvai.mcp_client import ToolFailed
from cvai.memory import episodes
from cvai.observability import RunRecorder
from cvai.orchestrator.state import Results, RunContext, Task, WriterState
from cvai.prompts import load_prompt
from cvai.provider.errors import AIError, ProviderMisconfigured, QuotaExhausted
from cvai.provider.gemini import MediaPart
from cvai.resume.contracts import ContactInfo, StructuredResume
from cvai.scoring.ats import score_resume
from cvai.scoring.match import MatchScore, SkillStatus
from cvai.scoring.skills import states_skill
from cvai.scoring.writing import score_writing

logger = logging.getLogger(__name__)

#: One retry per agent call. The provider already retries transport errors by
#: itself; this covers an unusable answer.
MAX_ATTEMPTS = 2
#: Writer passes: the first draft and one revision.
MAX_WRITER_ROUNDS = 2

T = TypeVar("T")


class NotUsable(Exception):
    """The input turned out to be something else, e.g. not a resume.

    Not a fault and not worth a retry: the user has to supply something else.
    """

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class AgentFailed(Exception):
    """An agent failed for good. Carries a code and a user-safe message."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def attempt(agent: Agent, call: Callable[[], T], recorder: RunRecorder) -> T:
    """Run an agent call, retrying once when a retry could help."""
    for number in range(1, MAX_ATTEMPTS + 1):
        try:
            return call()
        except (NotUsable, AgentFailed):
            raise
        except (QuotaExhausted, ProviderMisconfigured) as exc:
            # Asking again immediately only spends more of the same quota.
            raise AgentFailed(exc.code, exc.message) from exc
        except Exception as exc:  # noqa: BLE001 - the boundary described above
            code, message = "unexpected", "That step could not be completed."
            if isinstance(exc, AIError):
                code, message = exc.code, exc.message
            elif isinstance(exc, ToolFailed):
                code = "tool_unavailable"
            # The type only: an exception text can quote the resume. A provider
            # error's detail is the API's own message, which helps diagnosis.
            detail = None
            if isinstance(exc, AIError):
                cause = type(exc.__cause__).__name__ if exc.__cause__ else None
                detail = ", ".join(x for x in (cause, exc.detail) if x) or None
            logger.warning(
                "%s agent failed (attempt %s): %s%s", agent.value, number, type(exc).__name__,
                f" ({detail})" if detail else "",
            )
            if number == MAX_ATTEMPTS:
                raise AgentFailed(code, message) from exc
            recorder.record(agent=agent, action="retry", status="ok", detail=f"Trying again ({code}).")
    raise AssertionError("unreachable")


def blocked_by(task: Task | WriterState) -> list[str]:
    """Planned dependencies of this capability that did not deliver."""
    planned = {name for stage in task["plan"] for name in stage}
    needed = {c.value for c in REGISTRY[Capability(task["capability"])].depends_on}
    return sorted(
        name
        for name in needed & planned
        if task["outcomes"].get(name, {}).get("status") != "ok"
    )


def _result(
    capability: str,
    recorder: RunRecorder,
    *,
    output: dict[str, Any] | None = None,
    status: str = "ok",
    code: str | None = None,
    message: str | None = None,
) -> Results:
    outcome = {"status": status, "code": code, "message": message}
    return {
        "outputs": {} if output is None else {capability: output},
        "outcomes": {capability: outcome},
        "steps": recorder.as_dicts(),
    }


def _skipped(task: Task | WriterState, blockers: list[str], recorder: RunRecorder) -> Results:
    capability = Capability(task["capability"])
    names = ", ".join(blockers)
    recorder.record(
        agent=REGISTRY[capability].agent,
        action="skip",
        status="skipped",
        capability=capability,
        detail=f"Needs {names}.",
    )
    return _result(
        capability.value,
        recorder,
        status="skipped",
        code="dependency_unavailable",
        message=f"Skipped because an earlier step did not finish: {names}.",
    )


Handler = Callable[[Task, RunContext, RunRecorder], dict[str, Any]]


def specialist(agent: Agent, handler: Handler) -> Callable[[Task, Runtime[RunContext]], Results]:
    """Turn a handler into a graph node."""

    def node(task: Task, runtime: Runtime[RunContext]) -> Results:
        recorder = RunRecorder()
        capability = task["capability"]
        if blockers := blocked_by(task):
            return _skipped(task, blockers, recorder)
        try:
            output = attempt(agent, lambda: handler(task, runtime.context, recorder), recorder)
        except NotUsable as exc:
            return _result(capability, recorder, status="empty", code=exc.code, message=exc.message)
        except AgentFailed as exc:
            return _result(capability, recorder, status="failed", code=exc.code, message=exc.message)
        return _result(capability, recorder, output=output)

    return node


# --- reading earlier outputs --------------------------------------------------


def _resume_of(task: Task | WriterState) -> StructuredResume:
    return StructuredResume.model_validate(
        task["outputs"][Capability.RESUME_ANALYSIS.value]["structured"]
    )


def _job_of(task: Task | WriterState) -> StructuredJob | None:
    data = task["outputs"].get(Capability.JOB_ANALYSIS.value)
    return StructuredJob.model_validate(data) if data else None


def _match_of(task: Task | WriterState) -> MatchScore | None:
    data = task["outputs"].get(Capability.SKILL_MATCHING.value)
    return MatchScore.from_dict(data) if data else None


# --- handlers -----------------------------------------------------------------


def _document_text(
    kind: str, agent: Agent, capability: Capability, context: RunContext, recorder: RunRecorder
) -> str | None:
    """The text of an uploaded file, read by the `parse_resume`/`parse_job` tool."""
    document = _read_document(kind, agent, capability, context, recorder)
    return document["text"] if document else None


def _read_document(
    kind: str, agent: Agent, capability: Capability, context: RunContext, recorder: RunRecorder
) -> dict[str, Any] | None:
    file = context.files.get(kind)
    if file is None:
        return None
    tool = f"parse_{kind}"
    image_type = _IMAGE_TYPES.get(file.filename.rsplit(".", 1)[-1].lower())
    if image_type:
        # A photo or screenshot of a resume: only the model can read it.
        with recorder.timed(agent=agent, action="read_image", capability=capability) as tracked:
            text = _transcribe(file.content_base64, image_type, context)
            if not text:
                tracked.status = "empty"
                tracked.detail = "Not readable (image)."
                raise NotUsable("no_text_layer", "Almost no text could be read from that image.")
            tracked.detail = f"Image read by the model: {len(text.split())} words."
        return {"text": text, "page_count": 1, "word_count": len(text.split())}
    with recorder.timed(
        agent=agent, action="read_file", capability=capability, tool=tool
    ) as tracked:
        document = context.team.tools.call(
            tool, filename=file.filename, content_base64=file.content_base64
        )
        if (error := document.get("error")) and error["code"] == "no_text_layer":
            # A scanned or image-only PDF: the model reads the page instead.
            text = _transcribe(file.content_base64, "application/pdf", context)
            if text:
                tracked.detail = f"Scanned PDF, read by the model: {len(text.split())} words."
                return {"text": text, "page_count": 1, "word_count": len(text.split())}
        if error := document.get("error"):
            tracked.status = "empty"
            tracked.detail = f"Not readable ({error['code']})."
            raise NotUsable(error["code"], error["message"])
        tracked.detail = f"{document['word_count']} words, {document['page_count']} page(s)."
    return document


#: Below this a transcription is no better than the empty text layer.
_MIN_TRANSCRIBED_CHARS = 200
_IMAGE_TYPES = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}


def _transcribe(content_base64: str, mime_type: str, context: RunContext) -> str | None:
    """The words on a scanned PDF or an image, read by the model. None when
    there is no provider or the page still yields too little to work with."""
    provider = context.team.provider
    if provider is None:
        return None
    try:
        data = base64.b64decode(content_base64, validate=True)
    except (binascii.Error, ValueError):
        return None
    text = provider.text(
        system=load_prompt("resume", "transcribe"),
        prompt="Transcribe this document.",
        media=MediaPart(data=data, mime_type=mime_type),
        model=provider.fast_model,
        max_output_tokens=4096,
        ledger=context.ledger,
    )
    return text if len(text.strip()) >= _MIN_TRANSCRIBED_CHARS else None


def run_resume(task: Task, context: RunContext, recorder: RunRecorder) -> dict[str, Any]:
    given = task["inputs"].get("resume") or {}
    if given.get("structured"):
        # A saved resume was parsed when it was uploaded. Only the score is
        # recomputed, which costs nothing.
        resume = StructuredResume.model_validate(given["structured"])
        with recorder.timed(
            agent=Agent.RESUME, action="reuse_resume", capability=Capability.RESUME_ANALYSIS
        ) as tracked:
            score = score_resume(resume)
            tracked.detail = "Used the saved structure."
        return {
            "is_resume": True,
            "structured": resume.model_dump(),
            "ats": score.as_dict(),
            "text": given.get("text"),
        }

    text, pages = given.get("text"), None
    if not text:
        document = _read_document("resume", Agent.RESUME, Capability.RESUME_ANALYSIS, context, recorder)
        if document:
            text, pages = document["text"], document["page_count"]
    if not text:
        raise NotUsable("empty_document", "There is no text to read in that resume.")
    result = analyze_resume(
        text,
        provider=context.team.provider,
        explain=Capability.RESUME_ANALYSIS.value in task["selected"],
        ledger=context.ledger,
        recorder=recorder,
    )
    if not result["is_resume"]:
        raise NotUsable("not_a_resume", str(result["reason"] or "That document is not a resume."))
    # Page count is known only for a file; the site's chatbot comments on it.
    return {**result, "text": text, "page_count": pages}


def run_job(task: Task, context: RunContext, recorder: RunRecorder) -> dict[str, Any]:
    given = task["inputs"].get("job") or {}
    if given.get("structured"):
        job = StructuredJob.model_validate(given["structured"])
        recorder.record(
            agent=Agent.JOB,
            action="reuse_job",
            status="ok",
            capability=Capability.JOB_ANALYSIS,
            detail="Used the saved structure.",
        )
    elif given.get("job_id"):
        found = context.team.job.find(job_id=given["job_id"], recorder=recorder)
        if not found:
            raise NotUsable("job_not_found", "That posting is not listed any more.")
        job = found[0].structured
    else:
        text = given.get("text") or _document_text(
            "job", Agent.JOB, Capability.JOB_ANALYSIS, context, recorder
        )
        job = context.team.job.parse(
            text, image=context.job_image, ledger=context.ledger, recorder=recorder
        )
    if not job.is_job_posting:
        raise NotUsable("not_a_job_posting", job.rejection_reason or "That is not a job posting.")
    return job.model_dump(mode="json")


def run_matching(task: Task, context: RunContext, recorder: RunRecorder) -> dict[str, Any]:
    job = _job_of(task)
    assert job is not None  # a dependency: checked by blocked_by
    return context.team.matching.match(
        _resume_of(task),
        job,
        raw_text=task["outputs"][Capability.RESUME_ANALYSIS.value].get("text"),
        recorder=recorder,
    ).as_dict()


def run_job_search(task: Task, context: RunContext, recorder: RunRecorder) -> dict[str, Any]:
    """With a resume, every posting ranked by fit. Without one, a word search."""
    team = context.team
    resume_output = task["outputs"].get(Capability.RESUME_ANALYSIS.value)
    if not resume_output:
        # "Show me jobs" shares no word with any posting and still means all.
        listings = team.job.find(task["question"], recorder=recorder)
        matched = bool(listings)
        listings = listings or team.job.find(recorder=recorder)
        if not listings:
            raise NotUsable("no_jobs_found", "There are no postings yet.")
        return {
            "ranked": False,
            "matched_query": matched,
            "jobs": [j.model_dump(mode="json") for j in listings],
        }

    listings = team.job.find(recorder=recorder)
    if not listings:
        raise NotUsable("no_jobs_found", "There are no postings yet.")
    scores = team.matching.rank(
        _resume_of(task),
        [j.structured for j in listings],
        raw_text=resume_output.get("text"),
        recorder=recorder,
    )
    ranked = sorted(zip(scores, listings), key=lambda pair: (-pair[0].score, pair[1].id))
    return {
        "ranked": True,
        "matched_query": False,
        "jobs": [{**j.model_dump(mode="json"), "match": s.as_dict()} for s, j in ranked],
    }


def run_job_agent(task: Task, context: RunContext, recorder: RunRecorder) -> dict[str, Any]:
    searching = task["capability"] == Capability.JOB_SEARCH.value
    return (run_job_search if searching else run_job)(task, context, recorder)


def run_knowledge(task: Task, context: RunContext, recorder: RunRecorder) -> dict[str, Any]:
    assert context.team.knowledge is not None  # otherwise the capability is not offered
    answer = context.team.knowledge.answer(
        task["question"], language=task["language"], recorder=recorder
    )
    if answer.status == "tool_failure":
        raise AgentFailed("retrieval_failed", answer.answer)
    return answer.model_dump()


def run_interview(task: Task, context: RunContext, recorder: RunRecorder) -> dict[str, Any]:
    answers = [InterviewAnswer.model_validate(a) for a in task["inputs"]["interview_answers"]]
    return context.team.interview.review(
        answers,
        language=language_name(task["language"]),
        ledger=context.ledger,
        recorder=recorder,
    ).model_dump(mode="json")


def run_advisor(task: Task, context: RunContext, recorder: RunRecorder) -> dict[str, Any]:
    return context.team.advisor.advise(
        task["question"],
        match=_match_of(task),
        job=_job_of(task),
        language=language_name(task["language"]),
        ledger=context.ledger,
        recorder=recorder,
    ).model_dump(mode="json")


def language_name(code: str) -> str:
    return {"tr": "Turkish", "en": "English"}.get(code, "Turkish")


_LANGUAGE_WISH = {
    "English": re.compile(r"ingilizce|english", re.IGNORECASE),
    "Turkish": re.compile(r"türkçe|turkish", re.IGNORECASE),
}


def resume_language(code: str, memories: list[dict[str, Any]] | None) -> str:
    """The run's language, unless a remembered preference names the resume's
    language. Decided by code: a stated wish is followed every time."""
    for memory in memories or []:
        if memory.get("category") != "preference":
            continue
        text = str(memory.get("content") or "")
        if "cv" not in text.casefold() and "resume" not in text.casefold() and "özgeçmiş" not in text.casefold():
            continue
        for name, pattern in _LANGUAGE_WISH.items():
            if pattern.search(text):
                return name
    return language_name(code)


# --- the Writer/Critic loop ---------------------------------------------------


def _collect_facts(state: WriterState) -> list[Fact]:
    if state["capability"] == Capability.RESUME_CREATION.value:
        inputs = state["inputs"]
        facts = facts_from_interview(
            [InterviewAnswer.model_validate(a) for a in inputs.get("interview_answers") or []],
            [ConfirmedCompetency.model_validate(c) for c in inputs.get("confirmed_competencies") or []],
        )
    else:
        facts = facts_from_resume(_resume_of(state))
    if not facts:
        raise NotUsable("not_enough_information", "There is not enough information to write from yet.")
    return facts


def _missing_skills(state: WriterState, facts: list[Fact]) -> list[str]:
    """What the posting asks for and the candidate never mentioned."""
    match = _match_of(state)
    if match is not None:
        return [s.skill for s in match.skills if s.status is SkillStatus.MISSING]
    job = _job_of(state)
    text = "\n".join(f.text for f in facts)
    wanted = [*job.required_skills, *job.preferred_skills] if job else []
    return [s for s in wanted if not states_skill(s, text)]


def _job_skills(state: WriterState) -> list[str]:
    job = _job_of(state)
    return [*job.required_skills, *job.preferred_skills] if job else []


def write(state: WriterState, runtime: Runtime[RunContext]) -> dict[str, Any]:
    recorder = RunRecorder()
    if blockers := blocked_by(state):
        return dict(_skipped(state, blockers, recorder))

    context = runtime.context
    try:
        facts = (
            [Fact.model_validate(f) for f in state["facts"]]
            if state.get("facts")
            else _collect_facts(state)
        )
        report = CriticReport.model_validate(state["report"]) if state.get("report") else None
        if "episodes" not in state:
            state = {**state, "episodes": _recall_episodes(state, runtime, recorder)}
        options = {
            "request": state["question"],
            "remembered": "\n".join(f"- {m['content']}" for m in state.get("memories") or []),
            "examples": "\n".join(e["example"] for e in state.get("episodes") or []),
            "lessons": "\n".join(
                f"- {line}"
                for line in episodes.lessons_from(
                    [episodes.Episode.model_validate(e) for e in state.get("episodes") or []]
                )
            ),
            "language": resume_language(state["language"], state.get("memories")),
            "previous": DraftResume.model_validate(state["draft"]) if state.get("draft") else None,
            "issues": report.issues if report else None,
            "ledger": context.ledger,
            "recorder": recorder,
        }

        def call() -> DraftResume:
            if state["capability"] == Capability.RESUME_CREATION.value:
                return context.team.writer.create(facts, **options)
            return context.team.writer.tailor(
                facts, _job_of(state), missing_skills=_missing_skills(state, facts), **options
            )

        draft = attempt(Agent.WRITER, call, recorder)
    except NotUsable as exc:
        return dict(
            _result(state["capability"], recorder, status="empty", code=exc.code, message=exc.message)
        )
    except AgentFailed as exc:
        if state.get("draft"):
            # The revision failed, the first draft did not. Finish with that
            # one; `finish` removes what the Critic rejected.
            return {"rounds": MAX_WRITER_ROUNDS, "steps": recorder.as_dicts()}
        return dict(
            _result(state["capability"], recorder, status="failed", code=exc.code, message=exc.message)
        )

    return {
        "episodes": state["episodes"],
        "facts": [f.model_dump() for f in facts],
        "draft": draft.model_dump(),
        "report": None,
        "rounds": state.get("rounds", 0) + 1,
        "steps": recorder.as_dicts(),
    }


def _recall_episodes(state: WriterState, runtime: Runtime[RunContext], recorder: RunRecorder) -> list:
    """Earlier resumes for similar postings: what was done, what came of it."""
    if runtime.store is None or not state["flags"].get("episodes", True):
        return []
    job = _job_of(state)
    with recorder.timed(agent=Agent.MEMORY, action="recall_episodes") as tracked:
        found = episodes.recall(
            runtime.store, Agent.WRITER.value, state["capability"], job.title if job else None
        )
        tracked.detail = f"{len(found)} earlier episode(s)."
    return [{**e.model_dump(mode="json"), "example": e.as_example()} for e in found]


def review(state: WriterState, runtime: Runtime[RunContext]) -> dict[str, Any]:
    recorder = RunRecorder()
    report = runtime.context.team.critic.review(
        DraftResume.model_validate(state["draft"]),
        [Fact.model_validate(f) for f in state["facts"]],
        job_skills=_job_skills(state),
        ledger=runtime.context.ledger,
        recorder=recorder,
    )
    return {"report": report.model_dump(mode="json"), "steps": recorder.as_dicts()}


def finish(state: WriterState, runtime: Runtime[RunContext]) -> Results:
    """Remove what never found a source, and add the contact details."""
    recorder = RunRecorder()
    draft = DraftResume.model_validate(state["draft"])
    facts = [Fact.model_validate(f) for f in state["facts"]]
    report = CriticReport.model_validate(state["report"])
    job_skills = _job_skills(state)

    removed: list[CriticIssue] = list(report.issues)
    draft = strip(draft, removed)
    # Indexes shift when entries go, so nothing is assumed: check the result.
    while leftover := check(draft, facts, job_skills):
        removed += leftover
        draft = strip(draft, leftover)

    if removed:
        recorder.record(
            agent=Agent.CRITIC,
            action="remove_unsupported",
            status="ok",
            detail=f"Removed {len(removed)} claim(s) without a source.",
        )

    missing = _missing_skills(state, facts)
    draft.changes = [c for c in draft.changes if not any(states_skill(s, c) for s in missing)]

    creating = state["capability"] == Capability.RESUME_CREATION.value
    contact = (
        ContactInfo.model_validate(state["inputs"].get("contact") or {})
        if creating
        else _resume_of(state).contact
    )

    # Before and after, both computed by code.
    after = draft_to_resume(draft, contact)
    scores: dict[str, int | None] = {"quality_after": score_resume(after).score}
    if not creating:
        scores["quality_before"] = state["outputs"][Capability.RESUME_ANALYSIS.value]["ats"]["score"]
    writing = score_writing(draft, facts, job_skills)
    scores["writing_after"] = writing.score
    if not creating:
        scores["writing_before"] = score_writing(draft_from_resume(_resume_of(state)), facts, job_skills).score
    job, match = _job_of(state), _match_of(state)
    if job is not None and match is not None:
        scores["match_before"] = match.score
        try:
            scores["match_after"] = runtime.context.team.matching.match(after, job, recorder=recorder).score
        except ToolFailed:
            pass  # the resume is finished either way

    written = WrittenResume(
        **scores,
        contact=contact,
        resume=draft,
        rounds=state["rounds"],
        removed=removed,
        model_reviewed=report.model_reviewed,
        missing_skills=missing,
        writing_missed=writing.missed,
    )
    return _result(state["capability"], recorder, output=written.model_dump(mode="json"))


def _after_write(state: WriterState) -> str:
    if state["capability"] in state["outcomes"]:
        return END
    # A report that is still there means the revision failed.
    return "finish" if state.get("report") else "critic"


def _after_review(state: WriterState) -> str:
    approved = state["report"]["approved"]
    return "finish" if approved or state["rounds"] >= MAX_WRITER_ROUNDS else "writer"


def build_writer_graph():
    """Writer and Critic as their own graph.

    Separate so that the loop is one step of the main graph: an agent running
    beside it waits for the finished resume and not for the first draft.
    """
    graph = StateGraph(
        WriterState, context_schema=RunContext, input_schema=Task, output_schema=Results
    )
    graph.add_node("writer", write)
    graph.add_node("critic", review)
    graph.add_node("finish", finish)
    graph.add_edge(START, "writer")
    graph.add_conditional_edges("writer", _after_write, ["critic", "finish", END])
    graph.add_conditional_edges("critic", _after_review, ["writer", "finish"])
    graph.add_edge("finish", END)
    return graph.compile()

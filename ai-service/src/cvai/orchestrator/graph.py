"""The executor: carries out the router's plan, stage by stage.

    memory_load -> orchestrate -> dispatch -> (specialists) -> collect -> ...
                                     ^______________________________|
    ... -> finalize -> memory_write -> reflection -> summarize

`orchestrate` is the manager: it decides which capabilities the request needs.
`dispatch` starts every capability of the current stage at once, `collect`
waits for all of them and moves on to the next stage. What an agent produces is
in the state for the stages after it.

The memory nodes are described in `cvai.memory`. Each of them is skipped when
the run has no store, no account, or its flag switched off.
"""

from __future__ import annotations

import logging
import os
import uuid
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

# LangGraph brings LangSmith along, which uploads traces when these are set in
# the environment. A trace here would contain someone's resume, so it is
# switched off in code and not left to configuration.
os.environ["LANGSMITH_TRACING"] = "false"
os.environ["LANGCHAIN_TRACING_V2"] = "false"

from langchain_core.messages import AIMessage, HumanMessage  # noqa: E402
from langgraph.graph import END, START, StateGraph  # noqa: E402
from langgraph.runtime import Runtime  # noqa: E402
from langgraph.types import Send  # noqa: E402

from cvai.capabilities import (  # noqa: E402
    ALL_CAPABILITIES,
    REGISTRY,
    Agent,
    Capability,
    Requirement,
    topological_stages,
    with_dependencies,
)
from cvai.learning import routing  # noqa: E402
from cvai.memory import conversation, episodes, semantic  # noqa: E402
from cvai.observability import RunRecorder  # noqa: E402
from cvai.orchestrator import specialists  # noqa: E402
from cvai.orchestrator.router import route, validate  # noqa: E402
from cvai.orchestrator.state import AgentTeam, RunContext, RunState, Task, UploadedFile  # noqa: E402
from cvai.provider.gemini import MediaPart  # noqa: E402

logger = logging.getLogger(__name__)

#: These need stored companies, documents or applications, which arrive in a
#: later phase. Until then the router is not offered them, so a run
#: refuses openly instead of returning an invented result.
NOT_YET_AVAILABLE = frozenset(
    {
        Capability.COMPANY_ANALYSIS,
        Capability.DOCUMENT_SEARCH,
        Capability.APPLICATION_ANALYSIS,
    }
)

_NODE_OF = {
    Agent.INTERVIEW: "interview",
    Agent.RESUME: "resume",
    Agent.JOB: "job",
    Agent.MATCHING: "matching",
    Agent.KNOWLEDGE: "knowledge",
    Agent.WRITER: "writer",
    Agent.CAREER: "advisor",
}


def enabled_capabilities(team: AgentTeam) -> frozenset[Capability]:
    unavailable = set(NOT_YET_AVAILABLE)
    if team.knowledge is None:
        unavailable.add(Capability.RAG_SEARCH)
    return frozenset(ALL_CAPABILITIES) - unavailable


def available_context(state: RunState) -> frozenset[Requirement]:
    """What this request brought along."""
    inputs = state["inputs"]
    found = set()
    if inputs.get("resume"):
        found.add(Requirement.RESUME)
    if inputs.get("job"):
        found.add(Requirement.JOB)
    if inputs.get("interview_answers") or inputs.get("confirmed_competencies"):
        found.add(Requirement.INTERVIEW)
    if state["user_id"]:
        found.add(Requirement.ACCOUNT)
    return frozenset(found)


# --- nodes --------------------------------------------------------------------


def _remembers(state: RunState, runtime: Runtime[RunContext], flag: str) -> bool:
    return runtime.store is not None and state["flags"].get(flag, True)


def _writes_resume(state: RunState) -> str | None:
    planned = {name for stage in state["plan"] for name in stage}
    for name in (Capability.RESUME_OPTIMIZATION.value, Capability.RESUME_CREATION.value):
        if name in planned:
            return name
    return None


def memory_load(state: RunState, runtime: Runtime[RunContext]) -> dict[str, Any]:
    """What is remembered about this user that bears on this request."""
    if not (state["user_id"] and _remembers(state, runtime, "memory")):
        return {"memories": []}
    recorder = RunRecorder()
    with recorder.timed(agent=Agent.MEMORY, action="recall_memories") as tracked:
        found = semantic.load(runtime.store, state["user_id"], state["question"])
        tracked.detail = f"{len(found)} memory item(s)."
    return {"memories": [m.model_dump(mode="json") for m in found], "steps": recorder.as_dicts()}


def orchestrate(state: RunState, runtime: Runtime[RunContext]) -> dict[str, Any]:
    recorder = RunRecorder()
    context = available_context(state)
    enabled = enabled_capabilities(runtime.context.team)

    with recorder.timed(agent=Agent.ORCHESTRATOR, action="plan") as tracked:
        if state["requested"] is not None:
            decision = validate(
                intent="direct_request",
                proposed=state["requested"],
                reason="Chosen by the caller.",
                context=context,
                enabled=enabled,
            )
        else:
            decision = route(
                state["question"],
                provider=runtime.context.team.provider,
                context=context,
                ledger=runtime.context.ledger,
                enabled=enabled,
                history=conversation.history(state["messages"], state["summary"]),
                examples=(
                    routing.similar(runtime.store, state["question"])
                    if runtime.store is not None
                    else None
                ),
            )
        to_run = with_dependencies(set(decision.selected), context) & enabled
        plan = topological_stages(to_run)
        tracked.detail = f"Chose {len(decision.selected)}, runs {len(to_run)} in {len(plan)} stage(s)."

    return {
        "decision": decision.as_dict(),
        "plan": [[c.value for c in stage] for stage in plan],
        "stage": 0,
        "steps": recorder.as_dicts(),
    }


def dispatch(state: RunState) -> dict[str, Any]:
    """A fixed point to branch from; the branching itself is `_next_tasks`."""
    return {}


def _next_tasks(state: RunState) -> list[Send] | str:
    if state["stage"] >= len(state["plan"]):
        return "finalize"
    return [
        Send(
            _NODE_OF[REGISTRY[Capability(name)].agent],
            Task(
                capability=name,
                question=state["question"],
                language=state["language"],
                inputs=state["inputs"],
                outputs=state["outputs"],
                outcomes=state["outcomes"],
                plan=state["plan"],
                selected=state["decision"]["selected_capabilities"],
                memories=state["memories"],
                flags=state["flags"],
                history=conversation.history(state["messages"], state["summary"]),
            ),
        )
        for name in state["plan"][state["stage"]]
    ]


def collect(state: RunState) -> dict[str, Any]:
    return {"stage": state["stage"] + 1}


def finalize(state: RunState) -> dict[str, Any]:
    done = [outcome["status"] == "ok" for outcome in state["outcomes"].values()]
    status = "succeeded" if all(done) else "partial" if any(done) else "failed"
    reply = conversation.reply(state["outputs"], state["outcomes"])
    return {"status": status, "messages": [AIMessage(reply)]}


def memory_write(state: RunState, runtime: Runtime[RunContext]) -> dict[str, Any]:
    """Keep what the user said about themselves, through the memory tools.

    Only for free text: a button press says nothing about the person.
    """
    if not (state["user_id"] and state["requested"] is None and _remembers(state, runtime, "memory")):
        return {}
    if state["flags"].get("economy"):
        # The quota is nearly spent (see monitoring/remediation.py): the answer
        # gets it, the memory update waits.
        return {}
    recorder = RunRecorder()
    known = [semantic.Memory.model_validate(m) for m in state["memories"]]
    try:
        runtime.context.team.memory.update(
            runtime.store,
            state["user_id"],
            state["question"],
            known,
            ledger=runtime.context.ledger,
            recorder=recorder,
        )
    except Exception as exc:  # noqa: BLE001 - the answer is ready; memory can wait
        logger.warning("Memory was not updated: %s", type(exc).__name__)
    return {"steps": recorder.as_dicts()}


def reflection(state: RunState, runtime: Runtime[RunContext]) -> dict[str, Any]:
    """Note what the Writer did and what came of it, for similar runs later.

    Built by code from labels and scores, because episodes are shared by all
    users and must not carry anyone's words.
    """
    task = _writes_resume(state)
    written = state["outputs"].get(task) if task else None
    if not written or not _remembers(state, runtime, "episodes"):
        return {}
    job = state["outputs"].get(Capability.JOB_ANALYSIS.value) or {}
    # The writing score is the reward: it is what the Writer's choices move.
    # Match and ATS quality count facts, which an honest rewrite cannot add.
    episode = episodes.Episode(
        task=task,
        job_title=job.get("title"),
        strategies=written["resume"].get("strategies") or [],
        measure="writing",
        score_before=written.get("writing_before"),
        score_after=written.get("writing_after"),
        critic_rounds=written["rounds"],
        removed_claims=len(written["removed"]),
        missed=written.get("writing_missed") or [],
    )
    recorder = RunRecorder()
    with recorder.timed(agent=Agent.MEMORY, action="record_episode", capability=Capability(task)) as tracked:
        episodes.record(runtime.store, Agent.WRITER.value, state["run_id"], episode)
        tracked.detail = f"Gain {episode.gain if episode.gain is not None else 'unknown'}."
    return {"steps": recorder.as_dicts()}


def summarize(state: RunState, runtime: Runtime[RunContext]) -> dict[str, Any]:
    """Fold old turns into the summary once the thread grows long."""
    if not conversation.needs_summary(state["messages"]) or state["flags"].get("economy"):
        return {}
    try:
        return conversation.summarize(
            state["messages"], state["summary"], runtime.context.team.provider, runtime.context.ledger
        )
    except Exception as exc:  # noqa: BLE001 - a long thread is not a failure
        logger.warning("Conversation was not summarised: %s", type(exc).__name__)
        return {}


# --- graph --------------------------------------------------------------------


def build_graph(checkpointer: Any | None = None, store: Any | None = None):
    graph = StateGraph(RunState, context_schema=RunContext)

    for node in (
        memory_load, orchestrate, dispatch, collect, finalize, memory_write, reflection, summarize
    ):
        graph.add_node(node.__name__, node)

    handlers = {
        Agent.INTERVIEW: specialists.run_interview,
        Agent.RESUME: specialists.run_resume,
        Agent.JOB: specialists.run_job_agent,
        Agent.MATCHING: specialists.run_matching,
        Agent.KNOWLEDGE: specialists.run_knowledge,
        Agent.CAREER: specialists.run_advisor,
    }
    for agent, handler in handlers.items():
        graph.add_node(_NODE_OF[agent], specialists.specialist(agent, handler), input_schema=Task)
    graph.add_node(_NODE_OF[Agent.WRITER], specialists.build_writer_graph(), input_schema=Task)

    graph.add_edge(START, "memory_load")
    graph.add_edge("memory_load", "orchestrate")
    graph.add_edge("orchestrate", "dispatch")
    graph.add_conditional_edges("dispatch", _next_tasks, [*_NODE_OF.values(), "finalize"])
    for name in _NODE_OF.values():
        graph.add_edge(name, "collect")
    graph.add_edge("collect", "dispatch")
    graph.add_edge("finalize", "memory_write")
    graph.add_edge("memory_write", "reflection")
    graph.add_edge("reflection", "summarize")
    graph.add_edge("summarize", END)
    return graph.compile(checkpointer=checkpointer, store=store)


def _carry_over(graph: Any, config: dict, inputs: dict[str, Any]) -> dict[str, Any]:
    """Reuse the structure of a resume or posting read earlier in this thread."""
    if graph.checkpointer is None:
        return inputs
    previous = graph.get_state(config).values
    outputs = previous.get("outputs") or {}
    resume = outputs.get(Capability.RESUME_ANALYSIS.value)
    if not inputs.get("resume") and resume:
        inputs["resume"] = {"structured": resume["structured"], "text": resume.get("text")}
    job = outputs.get(Capability.JOB_ANALYSIS.value)
    if not inputs.get("job") and job:
        inputs["job"] = {"structured": job}
    return inputs


@lru_cache(maxsize=1)
def default_graph():
    return build_graph()


@dataclass(frozen=True)
class RunResult:
    run_id: str
    thread_id: str
    status: str
    decision: dict[str, Any]
    executed_plan: list[list[str]]
    outputs: dict[str, Any]
    outcomes: dict[str, Any]
    steps: list[dict[str, Any]]
    usage: dict[str, Any]


def run(
    question: str,
    *,
    team: AgentTeam,
    inputs: dict[str, Any] | None = None,
    files: dict[str, UploadedFile] | None = None,
    job_image: MediaPart | None = None,
    user_id: str | None = None,
    thread_id: str | None = None,
    language: str = "tr",
    capabilities: list[str] | None = None,
    graph: Any | None = None,
    flags: dict[str, bool] | None = None,
) -> RunResult:
    """Carry out one request from start to finish.

    With a checkpointer the thread remembers its earlier turns, and a resume or
    posting read in one of them is used again when this request brings none.
    """
    graph = graph or default_graph()
    thread = thread_id or str(uuid.uuid4())
    run_id = str(uuid.uuid4())
    config = {"configurable": {"thread_id": thread}}
    inputs = _carry_over(graph, config, dict(inputs or {}))
    context = RunContext(team=team, files=files or {}, job_image=job_image)
    start = {
        "user_id": user_id,
        "thread_id": thread,
        "run_id": run_id,
        "flags": flags or {},
        "question": question,
        "language": language,
        "inputs": inputs,
        "requested": capabilities,
        "decision": {},
        "plan": [],
        "stage": 0,
        "status": "running",
        # None clears what the previous turn left behind; see `state.merge`.
        "outputs": None,
        "outcomes": None,
        "steps": None,
        "messages": [HumanMessage(question)],
        "memories": [],
    }
    if graph.checkpointer is None or not graph.get_state(config).values:
        start["summary"] = ""
    # One write at the end instead of one per step: a run is short, and every
    # write is a round trip to the database.
    persist = {"durability": "exit"} if graph.checkpointer is not None else {}
    final = graph.invoke(start, config=config, context=context, **persist)
    # Agents that ran side by side each numbered their own steps from one.
    steps = [{**step, "seq": number} for number, step in enumerate(final["steps"], start=1)]
    return RunResult(
        run_id=run_id,
        thread_id=thread,
        status=final["status"],
        decision=final["decision"],
        executed_plan=final["plan"],
        outputs=final["outputs"],
        outcomes=final["outcomes"],
        steps=steps,
        usage=context.ledger.snapshot(),
    )

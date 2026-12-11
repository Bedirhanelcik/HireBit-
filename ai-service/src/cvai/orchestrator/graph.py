"""The executor: carries out the router's plan, stage by stage.

    memory_load -> orchestrate -> dispatch -> (specialists) -> collect -> ...
                                     ^______________________________|
    ... -> finalize -> memory_write -> reflection

`orchestrate` is the manager: it decides which capabilities the request needs.
`dispatch` starts every capability of the current stage at once, `collect`
waits for all of them and moves on to the next stage. What an agent produces is
in the state for the stages after it.
"""

from __future__ import annotations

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
from cvai.observability import RunRecorder  # noqa: E402
from cvai.orchestrator import specialists  # noqa: E402
from cvai.orchestrator.router import route, validate  # noqa: E402
from cvai.orchestrator.state import AgentTeam, RunContext, RunState, Task, UploadedFile  # noqa: E402
from cvai.provider.gemini import MediaPart  # noqa: E402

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


def memory_load(state: RunState) -> dict[str, Any]:
    """Phase 3: load what is remembered about this user, and similar episodes."""
    return {"memories": [], "episodes": []}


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
            ),
        )
        for name in state["plan"][state["stage"]]
    ]


def collect(state: RunState) -> dict[str, Any]:
    return {"stage": state["stage"] + 1}


def finalize(state: RunState) -> dict[str, Any]:
    done = [outcome["status"] == "ok" for outcome in state["outcomes"].values()]
    if all(done):
        return {"status": "succeeded"}
    return {"status": "partial" if any(done) else "failed"}


def memory_write(state: RunState) -> dict[str, Any]:
    """Phase 3: store new facts the user stated."""
    return {}


def reflection(state: RunState) -> dict[str, Any]:
    """Phase 3: note what worked in this run, for similar ones later."""
    return {}


# --- graph --------------------------------------------------------------------


def build_graph(checkpointer: Any | None = None):
    graph = StateGraph(RunState, context_schema=RunContext)

    for node in (memory_load, orchestrate, dispatch, collect, finalize, memory_write, reflection):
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
    graph.add_edge("reflection", END)
    return graph.compile(checkpointer=checkpointer)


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
) -> RunResult:
    """Carry out one request from start to finish."""
    thread = thread_id or str(uuid.uuid4())
    context = RunContext(team=team, files=files or {}, job_image=job_image)
    start: RunState = {
        "user_id": user_id,
        "thread_id": thread,
        "question": question,
        "language": language,
        "inputs": inputs or {},
        "requested": capabilities,
        "decision": {},
        "plan": [],
        "stage": 0,
        "status": "running",
        "outputs": {},
        "outcomes": {},
        "steps": [],
        "memories": [],
        "episodes": [],
    }
    final = (graph or default_graph()).invoke(
        start, config={"configurable": {"thread_id": thread}}, context=context
    )
    # Agents that ran side by side each numbered their own steps from one.
    steps = [{**step, "seq": number} for number, step in enumerate(final["steps"], start=1)]
    return RunResult(
        run_id=str(uuid.uuid4()),
        thread_id=thread,
        status=final["status"],
        decision=final["decision"],
        executed_plan=final["plan"],
        outputs=final["outputs"],
        outcomes=final["outcomes"],
        steps=steps,
        usage=context.ledger.snapshot(),
    )

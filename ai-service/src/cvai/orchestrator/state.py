"""The data that moves through the run graph.

Everything in the state is plain JSON (dicts, lists, strings, numbers). That is
what allows a checkpointer to store it later without teaching it our classes.
Things that are not data, such as the agents and the usage ledger, travel in
`RunContext` instead and are never stored.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Annotated, Any, TypedDict

from langchain_core.messages import AnyMessage
from langgraph.graph.message import add_messages

from cvai.agents.advisor import AdvisorAgent
from cvai.agents.critic import CriticAgent
from cvai.agents.interview import InterviewAgent
from cvai.agents.job import JobAgent
from cvai.agents.knowledge import KnowledgeAgent
from cvai.agents.matching import MatchingAgent
from cvai.agents.writer import WriterAgent
from cvai.memory.semantic import MemoryAgent
from cvai.mcp_client import Tools
from cvai.provider.gemini import AIProvider, MediaPart, UsageLedger


def merge(left: dict[str, Any], right: dict[str, Any] | None) -> dict[str, Any]:
    """Combine results from agents that ran at the same time. None starts over:
    a thread keeps its state between runs, and a run starts with no results."""
    return {} if right is None else {**left, **right}


def append(left: list[Any], right: list[Any] | None) -> list[Any]:
    return [] if right is None else left + right


class Results(TypedDict):
    """What every specialist node may write. Parallel nodes write these
    together, so each field says how to combine."""

    #: Capability name -> that agent's output.
    outputs: Annotated[dict[str, Any], merge]
    #: Capability name -> {"status": ok | empty | failed | skipped, "code", "message"}.
    outcomes: Annotated[dict[str, Any], merge]
    #: Anonymous step records. Counts and codes, never resume text.
    steps: Annotated[list[dict[str, Any]], append]


class RunState(Results):
    user_id: str | None
    thread_id: str
    question: str
    language: str
    inputs: dict[str, Any]
    #: Capability names the caller chose directly; null lets the router decide.
    requested: list[str] | None

    #: What the router decided.
    decision: dict[str, Any]
    #: What runs: the decision plus the dependencies it needs, in stages.
    plan: list[list[str]]
    stage: int
    status: str

    run_id: str
    #: Switches for experiments: {"memory": bool, "episodes": bool}.
    flags: dict[str, bool]

    #: Short-term memory: this thread's conversation, and a summary of what
    #: was folded out of it.
    messages: Annotated[list[AnyMessage], add_messages]
    summary: str
    #: Long-term memories relevant to this request.
    memories: list[dict[str, Any]]


class Task(TypedDict):
    """One capability handed to one specialist node."""

    capability: str
    question: str
    language: str
    inputs: dict[str, Any]
    outputs: dict[str, Any]
    outcomes: dict[str, Any]
    plan: list[list[str]]
    selected: list[str]
    memories: list[dict[str, Any]]
    flags: dict[str, bool]
    history: str


class WriterState(Results):
    """The Writer/Critic loop: a Task plus the draft being worked on."""

    capability: str
    question: str
    language: str
    inputs: dict[str, Any]
    plan: list[list[str]]
    selected: list[str]
    memories: list[dict[str, Any]]
    flags: dict[str, bool]
    history: str
    #: Earlier resumes for similar postings, read before the first draft.
    episodes: list[dict[str, Any]]
    facts: list[dict[str, Any]]
    draft: dict[str, Any] | None
    report: dict[str, Any] | None
    rounds: int


@dataclass
class AgentTeam:
    """The specialists. A missing one removes its capabilities from the menu."""

    provider: AIProvider
    tools: Tools
    job: JobAgent
    matching: MatchingAgent
    writer: WriterAgent
    critic: CriticAgent
    advisor: AdvisorAgent
    interview: InterviewAgent
    memory: MemoryAgent
    knowledge: KnowledgeAgent | None = None

    @classmethod
    def build(
        cls,
        provider: AIProvider,
        tools: Tools,
        *,
        knowledge: KnowledgeAgent | None = None,
    ) -> "AgentTeam":
        return cls(
            provider=provider,
            tools=tools,
            job=JobAgent(provider, tools),
            matching=MatchingAgent(tools),
            writer=WriterAgent(provider),
            critic=CriticAgent(provider),
            advisor=AdvisorAgent(provider),
            interview=InterviewAgent(provider),
            memory=MemoryAgent(provider),
            knowledge=knowledge,
        )


@dataclass(frozen=True)
class UploadedFile:
    filename: str
    content_base64: str


@dataclass
class RunContext:
    team: AgentTeam
    ledger: UsageLedger = field(default_factory=UsageLedger)
    #: Uploads are kept out of the state so that a stored checkpoint never
    #: carries one. Keys: "resume", "job".
    files: dict[str, UploadedFile] = field(default_factory=dict)
    #: The posting as a picture.
    job_image: MediaPart | None = None

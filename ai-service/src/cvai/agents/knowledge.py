"""The Knowledge Agent: the existing ResearchAgent, as one of the team.

The research loop (decide, search, judge, refine, answer) is unchanged. This
wrapper gives it the shape the executor expects, lets it search through the
`rag_search` tool, and keeps its step texts, which quote the question, out of
the run record.
"""

from __future__ import annotations

from collections.abc import Callable

from cvai.capabilities import Agent, Capability
from cvai.contracts.advice import KnowledgeAnswer, KnowledgeSource
from cvai.knowledge.agent import AgentStatus, ResearchAgent
from cvai.knowledge.agent.contracts import SearchOutcome, ToolStatus
from cvai.knowledge.contracts import Passage
from cvai.mcp_client import ToolFailed, Tools
from cvai.observability import RunRecorder, optional_step


class McpSearch:
    """The search tool of the ResearchAgent, reached over MCP."""

    name = "rag_search"

    def __init__(self, tools: Tools) -> None:
        self._tools = tools

    def search(self, query: str, top_k: int = 5, source_file: str | None = None) -> SearchOutcome:
        try:
            found = self._tools.call("rag_search", query=query[:500], top_k=top_k)["passages"]
        except ToolFailed as exc:
            return SearchOutcome(status=ToolStatus.FAILED, passages=[], error=str(exc))
        return SearchOutcome(
            status=ToolStatus.OK if found else ToolStatus.EMPTY,
            passages=[Passage(**item) for item in found],
        )


class KnowledgeAgent:
    def __init__(self, research_agent: Callable[[str], ResearchAgent]) -> None:
        """`research_agent` builds the agent for a language code, when needed."""
        self._research_agent = research_agent

    def answer(
        self,
        question: str,
        *,
        language: str = "tr",
        recorder: RunRecorder | None = None,
    ) -> KnowledgeAnswer:
        with optional_step(
            recorder,
            agent=Agent.KNOWLEDGE,
            action="answer_from_sources",
            capability=Capability.RAG_SEARCH,
            tool="rag_search",
        ) as tracked:
            result = self._research_agent(language).run(question)
            if result.status is AgentStatus.TOOL_FAILURE:
                tracked.status = "failed"
            elif result.status is AgentStatus.INSUFFICIENT_CONTEXT:
                tracked.status = "empty"
            tracked.detail = (
                f"{len(result.tool_calls)} search(es), {len(result.sources)} source(s)."
            )

        return KnowledgeAnswer(
            answer=result.answer,
            status=result.status.value,
            sources=[
                KnowledgeSource(
                    source_file=p.source_file, page_number=p.page_number, chunk_id=p.chunk_id
                )
                for p in result.sources
            ],
            searches=len(result.tool_calls),
        )

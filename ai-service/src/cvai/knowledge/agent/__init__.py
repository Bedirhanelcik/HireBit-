"""RAG uzerine kurulu agent katmani.

Agent yalnizca cvai.knowledge.contracts tiplerini ve bir arama tool'unu gorur;
VectorStore / BM25Index / ChromaDB / EmbeddingModel detaylari disa acilmaz.
"""

from cvai.knowledge.agent.contracts import (
    AgentAction,
    AgentResult,
    AgentStatus,
    PassageAssessment,
    RetrievalDecision,
    SearchOutcome,
    Step,
    ToolCall,
    ToolStatus,
)
from cvai.knowledge.agent.loop import AgentLLM, ResearchAgent
from cvai.knowledge.agent.tools import RagSearchTool, SearchTool

__all__ = [
    "AgentAction",
    "AgentLLM",
    "AgentResult",
    "AgentStatus",
    "PassageAssessment",
    "RagSearchTool",
    "ResearchAgent",
    "RetrievalDecision",
    "SearchOutcome",
    "SearchTool",
    "Step",
    "ToolCall",
    "ToolStatus",
]

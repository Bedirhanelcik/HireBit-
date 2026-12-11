"""Short-term memory: the conversation of one thread.

Each run adds the user's message and a short reply written by code. When the
thread grows past `TOKEN_LIMIT`, everything but the last messages is folded
into a running summary by the model, as in the course's context lab.
"""

from __future__ import annotations

from typing import Any

from langchain_core.messages import AIMessage, AnyMessage, RemoveMessage
from langchain_core.messages.utils import count_tokens_approximately, trim_messages

from cvai.prompts import load_prompt
from cvai.provider.gemini import AIProvider, UsageLedger

TOKEN_LIMIT = 1500
KEEP_LAST = 4
HISTORY_TOKENS = 600


def history(messages: list[AnyMessage], summary: str) -> str:
    """What the agents are shown of earlier turns."""
    recent = trim_messages(
        messages[:-1],  # the last one is the request being answered
        max_tokens=HISTORY_TOKENS,
        strategy="last",
        token_counter=count_tokens_approximately,
        start_on="human",
    )
    lines = [f"Summary of earlier turns: {summary}"] if summary else []
    lines += [f"{'User' if m.type == 'human' else 'Assistant'}: {m.content}" for m in recent]
    return "\n".join(lines)


def reply(outputs: dict[str, Any], outcomes: dict[str, Any]) -> str:
    """A short account of the run, written without a model."""
    parts = []
    if (match := outputs.get("skill_matching")) is not None:
        parts.append(f"Match score {match['score']}/100.")
    if (found := outputs.get("job_search")) is not None:
        parts.append(f"Listed {len(found['jobs'])} postings.")
    for name in ("resume_optimization", "resume_creation"):
        if (written := outputs.get(name)) is not None:
            parts.append(f"Wrote a resume with {len(written['resume']['changes'])} change(s).")
    if (advice := outputs.get("career_recommendation")) is not None:
        parts.append(advice.get("summary") or "Gave advice.")
    if (answer := outputs.get("rag_search")) is not None:
        parts.append(answer["answer"][:400])
    if (analysis := outputs.get("resume_analysis")) is not None:
        parts.append(f"Resume quality {analysis['ats']['score']}/100.")
    failed = [name for name, o in outcomes.items() if o["status"] in ("failed", "empty")]
    if failed:
        parts.append(f"Could not complete: {', '.join(failed)}.")
    return " ".join(parts) or "Nothing was needed."


def needs_summary(messages: list[AnyMessage]) -> bool:
    return count_tokens_approximately(messages) > TOKEN_LIMIT and len(messages) > KEEP_LAST


def summarize(
    messages: list[AnyMessage], summary: str, provider: AIProvider, ledger: UsageLedger | None
) -> dict[str, Any]:
    old = messages[:-KEEP_LAST]
    transcript = "\n".join(f"{m.type}: {m.content}" for m in old)
    text = provider.text(
        system=load_prompt("memory", "summarize"),
        prompt=f"Summary so far: {summary or '(none)'}\n\nNew turns:\n{transcript}",
        ledger=ledger,
        model=provider.fast_model,
        max_output_tokens=400,
    )
    return {"summary": text.strip(), "messages": [RemoveMessage(id=m.id) for m in old]}


__all__ = ["AIMessage", "history", "needs_summary", "reply", "summarize"]

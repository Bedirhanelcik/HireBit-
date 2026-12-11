"""Long-term memory: what a user has told us about themselves.

The model is given two tools, `upsert_memory` and `delete_memory`, and decides
which to call after reading what the user said. Code then checks each call:
only the user's own words about themselves, nothing sensitive, nothing that
reaches someone else's namespace.

A memory is a preference or a goal ("one page", "backend roles"). It is never
a fact for a resume: the Writer reads memories as wishes and the Critic still
asks for a source.
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Literal

from langgraph.store.base import BaseStore
from pydantic import BaseModel, Field

from cvai.capabilities import Agent
from cvai.observability import RunRecorder, optional_step
from cvai.prompts import load_prompt
from cvai.provider.gemini import AIProvider, UsageLedger

MAX_MEMORIES = 100
LOAD_LIMIT = 20


def namespace(user_id: str) -> tuple[str, str]:
    return ("memories", user_id)


class MemoryCategory(str, Enum):
    GOAL = "goal"
    PREFERENCE = "preference"
    SKILL = "skill"
    BACKGROUND = "background"


class MemoryCall(BaseModel):
    """One tool call the model asks for."""

    tool: Literal["upsert_memory", "delete_memory"]
    #: Existing memory to replace or delete. Empty for a new one.
    memory_id: str | None = None
    content: str | None = Field(default=None, max_length=300)
    context: str | None = Field(default=None, max_length=200)
    category: MemoryCategory | None = None


class MemoryDecision(BaseModel):
    calls: list[MemoryCall] = Field(default_factory=list, max_length=5)


class Memory(BaseModel):
    id: str
    content: str
    category: MemoryCategory
    context: str | None = None
    updated_at: str


#: The prompt forbids these; this catches what slips through. Special category
#: data under KVKK article 6, contact details, and identity numbers.
_SENSITIVE = re.compile(
    # Health, about the person. Words are bounded so that health-care careers
    # ("hasta kabul görevlisi", "fizyoterapist") and words like "dinamik" pass.
    r"\b(?:\w+ )?hastas[ıi]\b|\bhastayım|\bhastalı[kğ]|\brahatsızlı[kğ]|sağlık (?:sorun|durum|problem)"
    r"|tanı kon|ilaç kullan|tedavi gör|\bengelli|\bhamile|\bgebe(?:yim|lik)?\b|\bdepresy|terapiye (?:gid|gör)"
    r"|psikiyatriste|psikolojik (?:destek|tedavi)"
    # Belief, politics, ethnicity, sexual life, unions, criminal records.
    r"|\bdin(?:i|im|ine|ini)?\b|\bdindar|inancı|\bnamaz|\boruç|\bateist|\bmüslüman|\bhristiyan|\byahudi|\balevi"
    r"|siyasi (?:görüş|parti)|siyasete|\bpartili|partiye üye|\betnik|\bırkı|\bcinsel|\beşcinsel|sendika üye|\bsabıka|\bhapis|\bmahkum"
    r"|health condition|\billness|\bdisease|\bpregnan|\bdisabilit|\bdisabled|\breligio|political (?:view|party|affiliation|belief)"
    r"|union member|\bethnic|sexual orientation"
    # Identity numbers and contact details.
    r"|tc kimlik|kimlik no|\b\d{11}\b|@|\+?\d[\d\s()-]{8,}\d",
    re.IGNORECASE,
)


def is_allowed(text: str) -> bool:
    return not _SENSITIVE.search(text)


def load(store: BaseStore, user_id: str, query: str | None = None) -> list[Memory]:
    items = store.search(namespace(user_id), query=query or None, limit=LOAD_LIMIT if query else MAX_MEMORIES)
    return [Memory(id=item.key, **item.value) for item in items]


def delete(store: BaseStore, user_id: str, memory_id: str) -> bool:
    if store.get(namespace(user_id), memory_id) is None:
        return False
    store.delete(namespace(user_id), memory_id)
    return True


def forget_all(store: BaseStore, user_id: str) -> int:
    memories = load(store, user_id)
    for memory in memories:
        store.delete(namespace(user_id), memory.id)
    return len(memories)


def format_for_prompt(memories: list[Memory]) -> str:
    return "\n".join(f"- ({m.category.value}) {m.content}" for m in memories)


class MemoryAgent:
    def __init__(self, provider: AIProvider) -> None:
        self._provider = provider

    def update(
        self,
        store: BaseStore,
        user_id: str,
        said: str,
        known: list[Memory],
        *,
        ledger: UsageLedger | None = None,
        recorder: RunRecorder | None = None,
    ) -> list[MemoryCall]:
        """Read what the user said and apply the memory calls that pass."""
        listing = "\n".join(f"[{m.id}] ({m.category.value}) {m.content}" for m in known) or "(none)"
        with optional_step(recorder, agent=Agent.MEMORY, action="update_memory") as tracked:
            decision = self._provider.structured(
                system=load_prompt("memory", "update"),
                prompt=f"Existing memories:\n{listing}\n\nThe user said:\n{said}",
                schema=MemoryDecision,
                ledger=ledger,
                model=self._provider.fast_model,
                max_output_tokens=768,
            )
            applied = self.apply(store, user_id, decision.calls, {m.id for m in known})
            saved = sum(c.tool == "upsert_memory" for c in applied)
            tracked.detail = (
                f"Saved {saved}, deleted {len(applied) - saved}, "
                f"refused {len(decision.calls) - len(applied)}."
            )
        return applied

    @staticmethod
    def apply(
        store: BaseStore, user_id: str, calls: list[MemoryCall], known_ids: set[str]
    ) -> list[MemoryCall]:
        applied = []
        ns = namespace(user_id)
        for call in calls:
            if call.tool == "delete_memory":
                if call.memory_id in known_ids:
                    store.delete(ns, call.memory_id)
                    applied.append(call)
                continue
            content = (call.content or "").strip()
            if not content or call.category is None or not is_allowed(content):
                continue
            # An id the model made up would let it write anywhere; a new
            # memory gets a fresh one instead.
            key = call.memory_id if call.memory_id in known_ids else str(uuid.uuid4())
            store.put(
                ns,
                key,
                {
                    "content": content,
                    "category": call.category.value,
                    "context": call.context if call.context and is_allowed(call.context) else None,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                },
            )
            applied.append(call.model_copy(update={"memory_id": key}))
        return applied

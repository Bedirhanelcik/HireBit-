"""Episodic memory: what worked in earlier runs, shared by all users.

Shared, so an episode holds nothing personal. It is built by code from labels
and numbers: the kind of task, the posting's title, the strategies the Writer
used, the scores before and after, and later the user's thumbs up or down.

Recall follows the course's episodic lab: 0.4 similarity, 0.3 importance and
0.3 recency.
"""

from __future__ import annotations

import math
from datetime import datetime, timezone

from langgraph.store.base import BaseStore
from pydantic import BaseModel, Field

from cvai.contracts.writing import Strategy

W_SIMILARITY, W_IMPORTANCE, W_RECENCY = 0.4, 0.3, 0.3
#: Days after which an episode counts half as recent.
HALF_LIFE_DAYS = 30


def namespace(agent: str) -> tuple[str, str]:
    return ("episodes", agent)


class Episode(BaseModel):
    task: str
    job_title: str | None = None
    strategies: list[Strategy] = Field(default_factory=list)
    #: Match score when there was a posting, resume quality otherwise.
    measure: str
    score_before: int | None = None
    score_after: int | None = None
    critic_rounds: int = 1
    removed_claims: int = 0
    #: Writing checks the finished resume failed (`cvai.scoring.writing`).
    missed: list[str] = Field(default_factory=list)
    #: -1, 0 or +1 from the user.
    feedback: int = 0
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    @property
    def gain(self) -> int | None:
        if self.score_before is None or self.score_after is None:
            return None
        return self.score_after - self.score_before

    def content(self) -> str:
        """The text that similarity is computed on."""
        return f"{self.task}: {self.job_title or 'no posting'}"

    def importance(self) -> float:
        gain = self.gain or 0
        return min(1.0, max(0.0, 0.5 + gain / 40 + 0.25 * self.feedback - 0.05 * self.removed_claims))

    def as_example(self) -> str:
        change = (
            f"{self.measure} {self.score_before} -> {self.score_after}"
            if self.gain is not None
            else "no score"
        )
        names = ", ".join(s.value for s in self.strategies) or "none"
        verdict = {1: ", user liked it", -1: ", user disliked it"}.get(self.feedback, "")
        missed = f" Missed: {', '.join(self.missed)}." if self.missed else ""
        return f"- {self.content()}. Strategies: {names}. {change}{verdict}.{missed}"


def record(store: BaseStore, agent: str, run_id: str, episode: Episode) -> None:
    store.put(namespace(agent), run_id, {**episode.model_dump(mode="json"), "content": episode.content()})


def rate(store: BaseStore, agent: str, run_id: str, rating: int) -> bool:
    item = store.get(namespace(agent), run_id)
    if item is None:
        return False
    episode = Episode.model_validate(item.value)
    episode.feedback = max(-1, min(1, rating))
    record(store, agent, run_id, episode)
    return True


def recall(
    store: BaseStore, agent: str, task: str, job_title: str | None, *, k: int = 3, now: datetime | None = None
) -> list[Episode]:
    now = now or datetime.now(timezone.utc)
    probe = Episode(task=task, job_title=job_title, measure="")
    found = store.search(namespace(agent), query=probe.content(), limit=12)

    def value(item) -> float:
        episode = Episode.model_validate(item.value)
        age = (now - datetime.fromisoformat(episode.created_at)).total_seconds() / 86400
        recency = math.pow(0.5, max(0.0, age) / HALF_LIFE_DAYS)
        similarity = item.score if item.score is not None else 0.0
        return W_SIMILARITY * similarity + W_IMPORTANCE * episode.importance() + W_RECENCY * recency

    ranked = sorted(found, key=value, reverse=True)[:k]
    return [Episode.model_validate(item.value) for item in ranked]


def lessons_from(found: list[Episode]) -> list[str]:
    """What the recalled runs got wrong, as instructions: each writing check
    missed in any of them, once, most important first."""
    from cvai.scoring.writing import lessons

    return lessons([name for episode in found for name in episode.missed])

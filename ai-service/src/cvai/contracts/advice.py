"""Advice and knowledge answers."""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field


class Verdict(str, Enum):
    APPLY = "apply"
    APPLY_AFTER_IMPROVING = "apply_after_improving"
    RECONSIDER = "reconsider"


class AdviceText(BaseModel):
    """What the model writes. It is never asked for the verdict."""

    summary: str = Field(default="", max_length=600)
    reasons: list[str] = Field(default_factory=list)
    next_steps: list[str] = Field(default_factory=list)
    skills_to_learn: list[str] = Field(default_factory=list)


class Advice(AdviceText):
    #: Decided from the score by code. Null when there was no match to judge.
    verdict: Verdict | None = None
    #: True below the apply threshold: the UI asks before submitting.
    low_score_warning: bool = False


class KnowledgeSource(BaseModel):
    source_file: str
    page_number: int | None = None
    chunk_id: str


class KnowledgeAnswer(BaseModel):
    answer: str
    status: str
    sources: list[KnowledgeSource] = Field(default_factory=list)
    searches: int = 0

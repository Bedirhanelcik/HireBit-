"""The first-resume interview: answers in, proposals and questions out."""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field

#: Shown with every result. This is a conversation aid, not an assessment.
NOT_A_TEST_NOTICE = "Bu psikolojik bir test değildir."


class Competency(str, Enum):
    COMMUNICATION = "communication"
    TEAMWORK = "teamwork"
    PROBLEM_SOLVING = "problem_solving"
    LEADERSHIP = "leadership"
    ADAPTABILITY = "adaptability"


class AnswerKind(str, Enum):
    #: Something about the person: school, project, volunteering.
    FACT = "fact"
    #: A choice in a what-would-you-do scenario. Never a fact about the past.
    SCENARIO = "scenario"


class InterviewAnswer(BaseModel):
    question: str = Field(max_length=500)
    answer: str = Field(min_length=1, max_length=4000)
    kind: AnswerKind = AnswerKind.FACT


class ConfirmedCompetency(BaseModel):
    """A competency the user explicitly accepted."""

    competency: Competency
    evidence: str = Field(min_length=1, max_length=500)


class InterviewQuestion(BaseModel):
    text: str
    kind: AnswerKind = AnswerKind.FACT
    #: Choices for a scenario card. Empty for an open question.
    options: list[str] = Field(default_factory=list)


class CompetencyProposal(BaseModel):
    competency: Competency
    #: Copied from one of the answers; checked by code, not trusted.
    evidence: str


class InterviewReview(BaseModel):
    """What the model returns."""

    proposed_competencies: list[CompetencyProposal] = Field(default_factory=list)
    next_questions: list[InterviewQuestion] = Field(default_factory=list)
    complete: bool = False


class InterviewResult(InterviewReview):
    """What the agent returns, after its checks."""

    notice: str = NOT_A_TEST_NOTICE
    #: Always true: a proposal reaches the resume only after the user accepts.
    needs_confirmation: bool = True

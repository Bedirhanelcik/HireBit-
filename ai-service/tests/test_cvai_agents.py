"""Each specialist on its own, with a scripted model."""

from __future__ import annotations

from datetime import date

import numpy as np
import pytest

from cvai.agents.advisor import AdvisorAgent
from cvai.agents.critic import CriticAgent, check, strip
from cvai.agents.interview import InterviewAgent
from cvai.agents.job import JobAgent
from cvai.agents.knowledge import KnowledgeAgent
from cvai.agents.matching import EmbeddingSimilarity, MatchingAgent
from cvai.agents.writer import WriterAgent, facts_from_interview, facts_from_resume
from cvai.contracts.advice import AdviceText, Verdict
from cvai.contracts.interview import (
    AnswerKind,
    Competency,
    CompetencyProposal,
    ConfirmedCompetency,
    InterviewAnswer,
    InterviewQuestion,
    InterviewReview,
)
from cvai.contracts.job import StructuredJob
from cvai.contracts.writing import CriticReview, IssueSource, SourcedLine, UnsupportedClaim
from cvai.knowledge.agent import AgentResult, AgentStatus
from cvai.knowledge.contracts import Passage
from cvai.observability import RunRecorder
from cvai.provider.errors import QuotaExhausted
from cvai.provider.gemini import MediaPart
from tests.fixtures.team import EMAIL, NAME, FakeModel, honest_draft, inventive_draft, job, resume

TODAY = date(2026, 12, 1)
FACTS = facts_from_resume(resume())


class TestJobAgent:
    def test_reads_text(self) -> None:
        model = FakeModel()
        result = JobAgent(model).parse("Backend Developer aranıyor")
        assert result.required_skills == ["Python", "Kafka"]
        assert model.media == []

    def test_reads_a_screenshot(self) -> None:
        model = FakeModel()
        image = MediaPart(b"png", "image/png")
        JobAgent(model).parse(image=image)
        assert model.media == [image]

    def test_something_else_is_recorded_as_empty(self) -> None:
        recorder = RunRecorder()
        model = FakeModel(StructuredJob=StructuredJob(is_job_posting=False))
        JobAgent(model).parse("Mercimek çorbası tarifi", recorder=recorder)
        assert recorder.steps[0].status == "empty"

    def test_needs_an_input(self) -> None:
        with pytest.raises(ValueError):
            JobAgent(FakeModel()).parse()


class TestMatchingAgent:
    def test_the_score_survives_an_embedding_outage(self) -> None:
        class Broken:
            def encode_similarity(self, texts):
                raise RuntimeError("no quota")

        recorder = RunRecorder()
        agent = MatchingAgent(EmbeddingSimilarity(Broken()))
        result = agent.match(resume(), job(), as_of=TODAY, recorder=recorder)
        assert result.score == MatchingAgent().match(resume(), job(), as_of=TODAY).score
        assert not result.similarity_used
        assert "not compared" in recorder.steps[0].detail

    def test_each_skill_name_is_embedded_once(self) -> None:
        class Counting:
            texts: list[str] = []

            def encode_similarity(self, texts):
                self.texts.extend(texts)
                return np.eye(len(texts), 64)

        encoder = Counting()
        agent = MatchingAgent(EmbeddingSimilarity(encoder))
        agent.match(resume(), job(), as_of=TODAY)
        agent.match(resume(), job(), as_of=TODAY)
        assert len(encoder.texts) == len(set(encoder.texts))


class TestWriterAgent:
    def test_contact_details_never_reach_the_model(self) -> None:
        model = FakeModel()
        WriterAgent(model).tailor(FACTS, job())
        prompt = model.prompts["DraftResume"][0]
        assert NAME not in prompt
        assert EMAIL not in prompt

    def test_facts_are_numbered_in_order(self) -> None:
        assert [f.id for f in FACTS] == ["F1", "F2", "F3", "F4", "F5", "F6"]

    def test_scenario_answers_are_not_facts(self) -> None:
        facts = facts_from_interview(
            [
                InterviewAnswer(question="Ne okudun?", answer="İstatistik okudum"),
                InterviewAnswer(
                    question="Arkadaşın gecikti, ne yaparsın?",
                    answer="İşi bölüşürüm",
                    kind=AnswerKind.SCENARIO,
                ),
            ],
            [ConfirmedCompetency(competency=Competency.TEAMWORK, evidence="işi bölüşürüm")],
        )
        assert [f.kind for f in facts] == ["statement", "confirmed competency"]

    def test_refuses_to_write_from_nothing(self) -> None:
        with pytest.raises(ValueError):
            WriterAgent(FakeModel()).create([])


class TestCriticCodeChecks:
    def test_an_honest_draft_passes(self) -> None:
        assert check(honest_draft(), FACTS, ["Python", "Kafka"]) == []

    def test_an_invented_skill_is_caught(self) -> None:
        issues = check(inventive_draft(), FACTS)
        assert [i.path for i in issues] == ["skills[1]"]

    @pytest.mark.parametrize(
        ("text", "sources"),
        [
            ("Gecikmeyi %60 azalttı.", ["F2"]),
            ("Kafka ile veri akışı kurdu.", ["F2"]),
            ("Docker ortamını yönetti.", ["F2"]),
            ("Kaynağı olmayan bir cümle.", []),
            ("Var olmayan kaynak.", ["F99"]),
            # PostgreSQL is a fact, but not the one this line cites.
            ("PostgreSQL ile raporlar hazırladı.", ["F2"]),
        ],
    )
    def test_unsupported_lines_are_caught(self, text: str, sources: list[str]) -> None:
        draft = honest_draft()
        draft.experience[0].bullets.append(SourcedLine(text=text, source_ids=sources))
        issues = check(draft, FACTS, ["Kafka"])
        assert [i.path for i in issues] == ["experience[0].bullets[1]"]

    @pytest.mark.parametrize(
        ("field", "value"),
        [("company", "Globex"), ("title", "Engineering Manager"), ("start_date", "2015")],
    )
    def test_altered_history_is_caught(self, field: str, value: str) -> None:
        draft = honest_draft()
        setattr(draft.experience[0], field, value)
        assert [i.path for i in check(draft, FACTS)] == ["experience[0]"]

    def test_the_same_number_in_turkish_notation_is_fine(self) -> None:
        person = resume()
        person.experience[0].bullets[0] = "Migrated 1,200,000 records."
        draft = honest_draft()
        draft.experience[0].bullets[0].text = "1.200.000 kaydı taşıdı."
        assert check(draft, facts_from_resume(person)) == []

    def test_an_ordinary_word_is_not_mistaken_for_a_skill(self) -> None:
        draft = honest_draft()
        draft.summary.text = "Quick to react and go further."
        assert check(draft, FACTS, ["React", "Go"]) == []

    def test_strip_removes_exactly_what_was_rejected(self) -> None:
        draft = inventive_draft()
        assert strip(draft, check(draft, FACTS)).skills == honest_draft().skills


class TestCriticAgent:
    def test_an_overstatement_found_by_the_model_is_rejected(self) -> None:
        found = CriticReview(
            unsupported=[
                UnsupportedClaim(path="summary", reason="Stronger than the source."),
                UnsupportedClaim(path="made.up[9]", reason="Not a claim."),
            ]
        )
        report = CriticAgent(FakeModel(CriticReview=found)).review(honest_draft(), FACTS)
        assert not report.approved
        assert [(i.path, i.found_by) for i in report.issues] == [("summary", IssueSource.MODEL)]

    def test_a_missing_model_review_is_stated(self) -> None:
        model = FakeModel(CriticReview=QuotaExhausted("wait"))
        report = CriticAgent(model).review(inventive_draft(), FACTS)
        assert not report.model_reviewed
        # The code checks still hold.
        assert [i.path for i in report.issues] == ["skills[1]"]


class TestAdvisorAgent:
    def match(self, **job_changes):
        return MatchingAgent().match(
            resume(), job().model_copy(update=job_changes), as_of=TODAY
        )

    def test_the_verdict_follows_the_score(self) -> None:
        low = self.match(required_skills=["Kafka", "Rust", "Scala"], preferred_skills=["Elm"])
        advice = AdvisorAgent(FakeModel()).advise("Başvurayım mı?", match=low)
        assert low.score < 50
        assert advice.verdict is Verdict.RECONSIDER
        assert advice.low_score_warning

    def test_only_measured_gaps_are_suggested(self) -> None:
        text = AdviceText(skills_to_learn=["kafka", "Python", "Blockchain"])
        advice = AdvisorAgent(FakeModel(AdviceText=text)).advise("?", match=self.match())
        assert advice.skills_to_learn == ["Kafka"]

    def test_without_a_match_there_is_no_verdict(self) -> None:
        advice = AdvisorAgent(FakeModel()).advise("Ne öğrenmeliyim?")
        assert advice.verdict is None
        assert not advice.low_score_warning


class TestInterviewAgent:
    ANSWERS = [InterviewAnswer(question="Kulüp?", answer="Satranç kulübünde turnuva düzenledim.")]

    def proposal(self, evidence: str) -> CompetencyProposal:
        return CompetencyProposal(competency=Competency.LEADERSHIP, evidence=evidence)

    def test_evidence_must_be_the_persons_own_words(self) -> None:
        review = InterviewReview(
            proposed_competencies=[
                self.proposal("Büyük bir ekibi yönetti"),
                self.proposal("turnuva düzenledim"),
            ]
        )
        result = InterviewAgent(FakeModel(InterviewReview=review)).review(self.ANSWERS)
        assert [p.evidence for p in result.proposed_competencies] == ["turnuva düzenledim"]
        assert result.needs_confirmation
        assert "psikolojik bir test değildir" in result.notice

    def test_questions_are_limited_and_stop_when_complete(self) -> None:
        questions = [InterviewQuestion(text=str(n)) for n in range(6)]
        going = InterviewAgent(
            FakeModel(InterviewReview=InterviewReview(next_questions=questions))
        ).review(self.ANSWERS)
        done = InterviewAgent(
            FakeModel(InterviewReview=InterviewReview(next_questions=questions, complete=True))
        ).review(self.ANSWERS)
        assert len(going.next_questions) == 3
        assert done.next_questions == []


class TestKnowledgeAgent:
    def test_sources_are_passed_on_and_the_question_is_not_recorded(self) -> None:
        class Research:
            def run(self, question: str) -> AgentResult:
                passage = Passage("cv.md::0", "cv.md", None, "metin", 1, 0.9)
                return AgentResult("Cevap", AgentStatus.ANSWERED, sources=[passage])

        recorder = RunRecorder()
        languages: list[str] = []

        def build(language: str) -> Research:
            languages.append(language)
            return Research()

        answer = KnowledgeAgent(build).answer("gizli soru", language="en", recorder=recorder)
        assert answer.sources[0].chunk_id == "cv.md::0"
        assert languages == ["en"]
        assert "gizli" not in str(recorder.as_dicts())

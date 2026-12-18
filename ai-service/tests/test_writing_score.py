"""The writing score: what the Writer controls, measured by code."""

from cvai.contracts.writing import DraftExperience, DraftResume, Fact, SourcedLine, SourcedSkill
from cvai.memory.episodes import Episode, lessons_from
from cvai.scoring.writing import LESSONS, score_writing

FACTS = [
    Fact(id="F1", kind="experience", text="title: Backend Developer; company: Acme"),
    Fact(id="F2", kind="achievement", text="Python ile API yazdım, yanıt süresini %40 azalttım"),
    Fact(id="F3", kind="skill", text="Python"),
    Fact(id="F4", kind="skill", text="PostgreSQL"),
]
JOB = ["Python", "PostgreSQL", "Kubernetes"]


def _line(text: str) -> SourcedLine:
    return SourcedLine(text=text, source_ids=["F2"])


def good() -> DraftResume:
    return DraftResume(
        headline=_line("Backend Geliştirici · Python ve PostgreSQL"),
        summary=_line(
            "Python ve PostgreSQL ile ölçeklenebilir API'ler geliştiren backend geliştirici. Acme'de "
            "yanıt süresini %40 azaltan servisler tasarladı. Veri modelleme, performans iyileştirme ve "
            "ekip içi kod incelemesinde deneyimli; üretim sistemlerinde sorumluluk almaya hazır."
        ),
        experience=[DraftExperience(title="Backend Developer", company="Acme", bullets=[
            _line("Python ile REST API geliştirerek yanıt süresini %40 azalttı ve PostgreSQL sorgularını iyileştirdi."),
        ])],
        skills=[SourcedSkill(name="Python"), SourcedSkill(name="PostgreSQL")],
    )


def test_a_tailored_draft_passes_every_check():
    score = score_writing(good(), FACTS, JOB)
    assert score.missed == []
    assert score.score == 100


def test_a_pasted_first_person_draft_without_summary_misses_the_checks():
    draft = DraftResume(
        experience=[DraftExperience(title="Backend Developer", bullets=[_line(FACTS[1].text)])],
        skills=[SourcedSkill(name="Python"), SourcedSkill(name="PostgreSQL")],
    )
    score = score_writing(draft, FACTS, JOB)
    # Kubernetes is not the candidate's, so it is never asked for.
    assert {"rewritten", "voice", "summary", "headline"} <= set(score.missed)
    assert "skills_surfaced" in score.missed  # PostgreSQL is only in the skills list
    assert score.score < 60


def test_skills_listed_but_never_used_in_prose_count_as_not_surfaced():
    draft = good()
    draft.summary = _line("Backend geliştirici. " * 10)
    draft.headline = _line("Backend Geliştirici")
    draft.experience[0].bullets = [_line("Yanıt süresini %40 azaltan bir servis geliştirdi ve ekibe aktardı.")]
    assert "skills_surfaced" in score_writing(draft, FACTS, JOB).missed


def test_turkish_nouns_ending_like_verbs_are_not_first_person():
    draft = good()
    draft.summary = _line(
        "Eğitim, yönetim ve iletişim alanlarında deneyimli; yardım masası süreçlerini Python ile "
        "otomatikleştiren, PostgreSQL üzerinde raporlar hazırlayan ve yanıt süresini %40 azaltan bir geliştirici."
    )
    assert "voice" not in score_writing(draft, FACTS, JOB).missed


def test_missed_checks_become_lessons_once_each_most_important_first():
    found = [Episode(task="t", measure="writing", missed=["summary", "skills_surfaced"]),
             Episode(task="t", measure="writing", missed=["summary"])]
    assert lessons_from(found) == [LESSONS["skills_surfaced"], LESSONS["summary"]]
    assert "Missed: summary" in found[1].as_example()

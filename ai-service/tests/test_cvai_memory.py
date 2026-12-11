"""The five kinds of memory, with an in-process store and a scripted model."""

from __future__ import annotations

import hashlib
import os
import re
import uuid
from datetime import datetime, timedelta, timezone

import numpy as np
import pytest
from fastapi.testclient import TestClient

from cvai.api.main import create_app
from cvai.config import CvaiSettings
from cvai.contracts.writing import Strategy
from cvai.memory import backend, conversation, episodes, semantic
from cvai.memory.semantic import MemoryCall, MemoryCategory, MemoryDecision
from cvai.orchestrator.graph import AgentTeam, build_graph, run
from tests.fixtures.team import TOOLS, FakeModel, inventive_draft, routed

USER = str(uuid.uuid4())
OTHER = str(uuid.uuid4())
RESUME = {"resume": {"text": "Deniz Kaya\nBackend Engineer, Northwind. Python, PostgreSQL."}}


def fake_embed(texts):
    """Shared words make close vectors; enough to make search meaningful."""
    rows = []
    for text in texts:
        vector = np.zeros(64)
        for word in re.findall(r"\w+", text.lower()):
            vector[hashlib.md5(word[:5].encode()).digest()[0] % 64] += 1
        rows.append((vector / (np.linalg.norm(vector) or 1)).tolist())
    return rows


def memory_graph():
    memory = backend.in_process(fake_embed, dims=64)
    return memory, build_graph(memory.checkpointer, memory.store)


def remember(*calls: MemoryCall) -> MemoryDecision:
    return MemoryDecision(calls=list(calls))


def upsert(content: str, memory_id: str | None = None) -> MemoryCall:
    return MemoryCall(
        tool="upsert_memory", content=content, category=MemoryCategory.GOAL, memory_id=memory_id
    )


def turn(model, graph, question="Merhaba", *, user=USER, thread="t1", inputs=None, **options):
    return run(
        question,
        team=AgentTeam.build(model, TOOLS),
        graph=graph,
        user_id=user,
        thread_id=thread,
        inputs=inputs,
        **options,
    )


class TestSemanticMemory:
    def test_a_stated_goal_is_kept_and_recalled(self) -> None:
        memory, graph = memory_graph()
        model = FakeModel(RoutingDecisionOut=routed(), MemoryDecision=remember(upsert("Backend rolleri arıyor")))
        turn(model, graph, "Backend rollerine bakıyorum")
        second = FakeModel(RoutingDecisionOut=routed(), MemoryDecision=remember())
        turn(second, graph, "Hangi backend ilanları var?", thread="t2")
        assert "Backend rolleri arıyor" in second.prompts["MemoryDecision"][0]

    def test_a_contradiction_replaces_the_old_memory(self) -> None:
        memory, _ = memory_graph()
        [first] = semantic.MemoryAgent.apply(memory.store, USER, [upsert("İzmir'de çalışmak istiyor")], set())
        known = {m.id for m in semantic.load(memory.store, USER)}
        semantic.MemoryAgent.apply(memory.store, USER, [upsert("Ankara'da çalışmak istiyor", first.memory_id)], known)
        assert [m.content for m in semantic.load(memory.store, USER)] == ["Ankara'da çalışmak istiyor"]

    def test_an_invented_id_cannot_overwrite_anything(self) -> None:
        memory, _ = memory_graph()
        [saved] = semantic.MemoryAgent.apply(memory.store, USER, [upsert("Bir", "someone-elses-id")], set())
        assert saved.memory_id != "someone-elses-id"

    @pytest.mark.parametrize(
        "content",
        [
            "Diyabet hastası",
            "Kalp hastalığı var",
            "Müslüman",
            "Bir siyasi partiye üye",
            "Hamile olduğu için uzaktan çalışmak istiyor",
            "Has a chronic illness",
            "E-postası deniz@example.com",
            "Telefonu 0532 111 22 33",
        ],
    )
    def test_sensitive_data_is_refused(self, content: str) -> None:
        memory, _ = memory_graph()
        assert semantic.MemoryAgent.apply(memory.store, USER, [upsert(content)], set()) == []
        assert semantic.load(memory.store, USER) == []

    @pytest.mark.parametrize(
        "content",
        [
            "Hastanede çalışmak istiyor",
            "Sağlık sektörüne geçmek istiyor",
            "Hasta kabul görevlisi olmak istiyor",
            "Fizyoterapist olarak çalışmak istiyor",
            "Dinamik bir ekipte çalışmak istiyor",
            "Political science okudu",
        ],
    )
    def test_a_career_in_health_care_is_not_sensitive(self, content: str) -> None:
        assert semantic.is_allowed(content)

    def test_users_cannot_see_each_others_memories(self) -> None:
        memory, _ = memory_graph()
        semantic.MemoryAgent.apply(memory.store, USER, [upsert("Veri bilimine geçmek istiyor")], set())
        assert semantic.load(memory.store, OTHER, "veri bilimi") == []
        assert semantic.delete(memory.store, OTHER, semantic.load(memory.store, USER)[0].id) is False

    def test_a_deleted_memory_does_not_come_back(self) -> None:
        memory, graph = memory_graph()
        semantic.MemoryAgent.apply(memory.store, USER, [upsert("Tek sayfa CV istiyor")], set())
        semantic.delete(memory.store, USER, semantic.load(memory.store, USER)[0].id)
        model = FakeModel(RoutingDecisionOut=routed(), MemoryDecision=remember())
        turn(model, graph, "CV'm kaç sayfa olmalı?")
        assert "Tek sayfa" not in model.prompts["MemoryDecision"][0]

    def test_a_button_press_or_a_guest_writes_nothing(self) -> None:
        _, graph = memory_graph()
        model = FakeModel(MemoryDecision=remember(upsert("x")))
        turn(model, graph, "Analiz", inputs=RESUME, capabilities=["resume_analysis"])
        turn(model, graph, "Ben backend istiyorum", user=None, thread="guest")
        assert "MemoryDecision" not in model.calls

    def test_memory_can_be_switched_off_for_an_experiment(self) -> None:
        _, graph = memory_graph()
        model = FakeModel(RoutingDecisionOut=routed(), MemoryDecision=remember(upsert("x")))
        turn(model, graph, "Backend istiyorum", flags={"memory": False})
        assert "MemoryDecision" not in model.calls


class TestConversation:
    def test_a_thread_remembers_the_resume_and_the_question(self) -> None:
        _, graph = memory_graph()
        first = FakeModel(RoutingDecisionOut=routed("resume_analysis"), MemoryDecision=remember())
        turn(first, graph, "CV'mi incele", inputs=RESUME)
        second = FakeModel(RoutingDecisionOut=routed("resume_optimization"), MemoryDecision=remember())
        result = turn(second, graph, "Şimdi onu daha kısa yap")
        assert "StructuredResume" not in second.calls  # not parsed again
        assert "CV'mi incele" in second.prompts["RoutingDecisionOut"][0]
        assert result.status == "succeeded"
        # The previous turn's results and steps are not mixed into this one.
        assert "resume_analysis" not in result.outcomes or result.outcomes["resume_analysis"]["status"] == "ok"
        assert result.steps[0]["seq"] == 1 and all(s["action"] != "classify_document" for s in result.steps)

    def test_threads_are_separate(self) -> None:
        _, graph = memory_graph()
        turn(FakeModel(RoutingDecisionOut=routed("resume_analysis")), graph, "CV'mi incele", inputs=RESUME)
        model = FakeModel(RoutingDecisionOut=routed())
        turn(model, graph, "Merhaba", thread="another")
        assert "CV'mi incele" not in model.prompts["RoutingDecisionOut"][0]

    def test_a_long_thread_is_summarised(self) -> None:
        _, graph = memory_graph()
        model = FakeModel(RoutingDecisionOut=routed(), MemoryDecision=remember())
        model.text = lambda **kwargs: "Kullanıcı backend rolleri arıyor."
        for number in range(8):
            turn(model, graph, f"Soru {number}: " + "uzun bir mesaj " * 60, user=None)
        state = graph.get_state({"configurable": {"thread_id": "t1"}}).values
        assert state["summary"] == "Kullanıcı backend rolleri arıyor."
        assert len(state["messages"]) <= conversation.KEEP_LAST + 2

    def test_the_reply_is_written_by_code(self) -> None:
        text = conversation.reply({"skill_matching": {"score": 61}}, {"skill_matching": {"status": "ok"}})
        assert text == "Match score 61/100."


class TestEpisodes:
    def test_a_tailoring_run_leaves_an_anonymous_episode(self) -> None:
        memory, graph = memory_graph()
        model = FakeModel(RoutingDecisionOut=routed("resume_optimization"), DraftResume=inventive_draft())
        result = turn(model, graph, "Uyarla", inputs={**RESUME, "job": {"text": "Backend Developer"}}, user=None)
        written = result.outputs["resume_optimization"]
        assert written["match_before"] is not None and written["match_after"] is not None
        [item] = memory.store.search(episodes.namespace("writer"))
        stored = str(item.value)
        assert item.key == result.run_id
        for private in ("Deniz", "Northwind", "Kafka becerisi"):
            assert private not in stored

    def test_the_writer_is_shown_what_worked(self) -> None:
        memory, graph = memory_graph()
        episodes.record(
            memory.store,
            "writer",
            "earlier",
            episodes.Episode(
                task="resume_optimization",
                job_title="Backend Developer",
                strategies=[Strategy.MATCHING_SKILLS_FIRST],
                measure="match",
                score_before=50,
                score_after=70,
            ),
        )
        model = FakeModel(RoutingDecisionOut=routed("resume_optimization"))
        turn(model, graph, "Uyarla", inputs={**RESUME, "job": {"text": "Backend Developer"}}, user=None)
        assert "matching_skills_first" in model.prompts["DraftResume"][0]

    def test_recall_prefers_useful_recent_similar_episodes(self) -> None:
        memory, _ = memory_graph()
        now = datetime.now(timezone.utc)

        def add(key, gain, days, title="Backend Developer", rating=0):
            episode = episodes.Episode(
                task="resume_optimization",
                job_title=title,
                measure="match",
                score_before=50,
                score_after=50 + gain,
                feedback=rating,
                created_at=(now - timedelta(days=days)).isoformat(),
            )
            episodes.record(memory.store, "writer", key, episode)

        add("helped", 20, 1)
        add("hurt", -10, 1)
        add("old", 20, 200)
        add("other", 20, 1, title="Muhasebe Uzmanı")
        found = episodes.recall(memory.store, "writer", "resume_optimization", "Backend Developer", k=1, now=now)
        assert found[0].gain == 20 and found[0].job_title == "Backend Developer"
        assert (now - datetime.fromisoformat(found[0].created_at)).days < 10

    def test_feedback_changes_an_episodes_weight(self) -> None:
        memory, _ = memory_graph()
        episode = episodes.Episode(task="resume_optimization", measure="match", score_before=50, score_after=60)
        episodes.record(memory.store, "writer", "run-1", episode)
        before = episode.importance()
        assert episodes.rate(memory.store, "writer", "run-1", -1)
        stored = episodes.Episode.model_validate(memory.store.get(episodes.namespace("writer"), "run-1").value)
        assert stored.importance() < before


class TestMemoryApi:
    def client(self, memory):
        settings = CvaiSettings(cvai_service_token="t", _env_file=None)
        app = create_app(settings=settings, provider=FakeModel(), include_rag=False, tools=TOOLS, memory=memory)
        return TestClient(app, headers={"Authorization": "Bearer t"})

    def test_lists_and_deletes_one_users_memories(self) -> None:
        memory, _ = memory_graph()
        semantic.MemoryAgent.apply(memory.store, USER, [upsert("Tek sayfa CV istiyor")], set())
        client = self.client(memory)
        listed = client.get("/v1/memories", params={"user_id": USER}).json()["memories"]
        assert [m["content"] for m in listed] == ["Tek sayfa CV istiyor"]
        assert client.delete(f"/v1/memories/{listed[0]['id']}", params={"user_id": OTHER}).status_code == 404
        assert client.delete(f"/v1/memories/{listed[0]['id']}", params={"user_id": USER}).status_code == 204
        assert client.get("/v1/memories", params={"user_id": USER}).json()["memories"] == []

    def test_a_thread_can_be_forgotten(self) -> None:
        memory, graph = memory_graph()
        turn(FakeModel(RoutingDecisionOut=routed("resume_analysis")), graph, "İncele", inputs=RESUME, user=None)
        assert self.client(memory).delete("/v1/threads/t1").status_code == 204
        assert not graph.get_state({"configurable": {"thread_id": "t1"}}).values

    def test_feedback_rates_the_episode(self) -> None:
        memory, _ = memory_graph()
        run_id = str(uuid.uuid4())
        episodes.record(memory.store, "writer", run_id, episodes.Episode(task="t", measure="match"))
        body = {"user_id": USER, "run_id": run_id, "target": "resume", "rating": 1}
        assert self.client(memory).post("/v1/feedback", json=body).status_code == 204
        assert memory.store.get(episodes.namespace("writer"), run_id).value["feedback"] == 1

    def test_without_a_database_memory_is_reported_off(self) -> None:
        settings = CvaiSettings(cvai_service_token="t", _env_file=None)
        app = create_app(settings=settings, provider=FakeModel(), include_rag=False, tools=TOOLS)
        response = TestClient(app).get("/v1/memories", params={"user_id": USER}, headers={"Authorization": "Bearer t"})
        assert response.status_code == 503


@pytest.mark.skipif(not os.environ.get("CVAI_DB_TESTS"), reason="needs SUPABASE_DB_URL; set CVAI_DB_TESTS=1")
def test_a_thread_survives_a_restart() -> None:
    dsn = CvaiSettings().database_url
    thread = f"test-{uuid.uuid4()}"
    first = backend.postgres(dsn, None)
    try:
        model = FakeModel(RoutingDecisionOut=routed("resume_analysis"))
        turn(model, build_graph(first.checkpointer, first.store), "CV'mi incele", inputs=RESUME, user=None, thread=thread)
    finally:
        first.close()
    second = backend.postgres(dsn, None)
    try:
        graph = build_graph(second.checkpointer, second.store)
        state = graph.get_state({"configurable": {"thread_id": thread}}).values
        assert state["messages"][0].content == "CV'mi incele"
        assert "resume_analysis" in state["outputs"]
    finally:
        second.checkpointer.delete_thread(thread)
        second.close()


class TestProcedural:
    def test_a_version_passes_only_when_clearly_better(self) -> None:
        from cvai.learning.gate import decide

        baseline = [50, 52, 48, 55, 60, 47, 51, 53, 49, 58]
        assert decide(baseline, [b + 6 for b in baseline]).promote
        noisy = [b + d for b, d in zip(baseline, [3, -2, 1, -3, 2, -1, 0, 1, -2, 2])]
        assert not decide(baseline, noisy).promote
        assert not decide(baseline[:4], [b + 9 for b in baseline[:4]]).promote

    def test_the_active_version_is_what_agents_load(self) -> None:
        from cvai.prompts import active_version, load_prompt, set_active, using

        try:
            set_active({"writer": "v2", "nobody": "v9"})
            assert active_version("writer") == "v2" and active_version("nobody") == "v1"
            assert "Keep the candidate's own numbers" in load_prompt("writer", "rules", language="Turkish")
            with using({"writer": "v1"}):
                assert "own numbers" not in load_prompt("writer", "rules", language="Turkish")
        finally:
            set_active({})

    def test_the_router_learns_from_corrections(self) -> None:
        from cvai.learning import routing

        memory, graph = memory_graph()
        routing.add(memory.store, "r1", "bu işe uygun muyum", ["skill_matching"])
        model = FakeModel(RoutingDecisionOut=routed())
        turn(model, graph, "bu iş bana uygun mu", user=None)
        assert "'bu işe uygun muyum' -> skill_matching" in model.prompts["RoutingDecisionOut"][0]


class TestRememberedLanguage:
    def test_a_remembered_resume_language_wins(self) -> None:
        from cvai.orchestrator.specialists import resume_language

        memories = [{"category": "preference", "content": "İngilizce CV tercih ediyor"}]
        assert resume_language("tr", memories) == "English"

    def test_other_memories_leave_the_run_language(self) -> None:
        from cvai.orchestrator.specialists import resume_language

        memories = [
            {"category": "skill", "content": "İngilizce B2"},
            {"category": "preference", "content": "Uzaktan çalışmak istiyor"},
        ]
        assert resume_language("tr", memories) == "Turkish"
        assert resume_language("en", None) == "English"

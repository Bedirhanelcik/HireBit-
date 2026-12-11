"""The MCP server, the client the agents use, and ESCO."""

from __future__ import annotations

import base64

import pytest

from cvai.contracts.job import StructuredJob
from cvai.esco import EscoClient
from cvai.knowledge.contracts import Passage, RetrievalResult, RetrievalStatus
from cvai.mcp_client import McpTools, ToolFailed
from cvai.mcp_server.server import create_server
from cvai.scoring.match import ScorableResume
from tests.fixtures.team import TOOLS, offline_services

TOOL_NAMES = {"rag_search", "parse_resume", "parse_job", "score_match", "esco_lookup", "list_jobs"}


def esco_hit(uri: str, title: str, *alternatives: str) -> dict:
    return {
        "_embedded": {
            "results": [
                {
                    "uri": uri,
                    "title": title,
                    "preferredLabel": {"en": title},
                    "alternativeLabel": {"en": list(alternatives)},
                }
            ]
        }
    }


class TestServer:
    def test_offers_the_planned_tools(self) -> None:
        assert set(TOOLS.tool_names()) >= TOOL_NAMES

    def test_the_real_server_runs_as_its_own_process(self) -> None:
        tools = McpTools()
        try:
            assert set(tools.tool_names()) >= TOOL_NAMES
        finally:
            tools.close()

    def test_a_resume_with_a_name_is_refused(self) -> None:
        resume = {"skills": ["Python"], "full_name": "Deniz Kaya"}
        with pytest.raises(ToolFailed):
            TOOLS.call("score_match", resume=resume, jobs=[{"required_skills": ["Python"]}])

    def test_one_name_two_labels_count_as_one_skill(self) -> None:
        answers = {"postgresql": esco_hit("esco:pg", "PostgreSQL"), "sql": {}}
        services = offline_services(esco_answers=answers)
        resume = ScorableResume(skills=["PostgreSQL"])
        job = StructuredJob(required_skills=["Postgres"])
        [score] = services.score(resume, [job])
        assert score.esco_used
        assert score.skills[0].status.value == "matched"

    def test_esco_links_names_the_synonym_list_does_not(self) -> None:
        answers = {
            "spreadsheet software": esco_hit("esco:sheets", "use spreadsheets software"),
            "use spreadsheets software": esco_hit("esco:sheets", "use spreadsheets software"),
        }
        services = offline_services(esco_answers=answers)
        resume = ScorableResume(skills=["use spreadsheets software"])
        [score] = services.score(resume, [StructuredJob(required_skills=["spreadsheet software"])])
        assert score.skills[0].matched_by in (None, "esco")

    def test_the_score_survives_an_esco_outage(self) -> None:
        services = offline_services()

        def down(text: str) -> dict:
            raise OSError("down")

        services.esco = EscoClient(None, fetch=down)
        [score] = services.score(ScorableResume(skills=["Python"]), [StructuredJob(required_skills=["Python"])])
        assert not score.esco_used
        assert score.skills[0].status.value == "matched"

    def test_reads_a_file(self) -> None:
        text = " ".join(["Python ve SQL ile veri analizi yaptım."] * 6)
        found = TOOLS.call(
            "parse_resume", filename="cv.txt", content_base64=base64.b64encode(text.encode()).decode()
        )
        assert found["word_count"] == 42
        assert {"Python", "SQL"} <= set(found["skills_mentioned"])

    def test_lists_and_filters_jobs(self) -> None:
        everything = TOOLS.call("list_jobs")["jobs"]
        one = TOOLS.call("list_jobs", job_id=everything[0]["id"])["jobs"]
        design = TOOLS.call("list_jobs", query="tasarım")["jobs"]
        assert len(everything) == 30 and one == everything[:1]
        assert design and design[0]["company"]["industry"] in ("Oyun", "Pazarlama ve Reklam")

    def test_searches_the_guides(self) -> None:
        class Rag:
            def retrieve(self, query, top_k=5, source_file=None):
                passage = Passage("ats-nedir.md::0", "ats-nedir.md", None, "ATS...", 1, 0.5)
                return RetrievalResult(status=RetrievalStatus.FOUND, passages=[passage])

        tools = McpTools(create_server(offline_services(rag=Rag())))
        try:
            found = tools.call("rag_search", query="ATS nedir")["passages"]
        finally:
            tools.close()
        assert found[0]["source_file"] == "ats-nedir.md"


class TestClient:
    def test_reconnects_after_the_connection_closes(self) -> None:
        tools = McpTools(create_server(offline_services()))
        try:
            assert tools.call("list_jobs", limit=1)["jobs"]
            tools.close()
            assert tools.call("list_jobs", limit=1)["jobs"]
        finally:
            tools.close()

    def test_an_unknown_tool_is_a_tool_failure(self) -> None:
        with pytest.raises(ToolFailed):
            TOOLS.call("delete_everything")


class TestEsco:
    def test_a_search_hit_counts_only_under_its_own_name(self) -> None:
        client = EscoClient(None, fetch=lambda text: esco_hit("esco:x", "react to emergencies"))
        assert client.lookup("React") is None

    def test_labels_lose_their_explanation(self) -> None:
        client = EscoClient(None, fetch=lambda text: esco_hit("esco:py", "Python (computer programming)"))
        assert client.lookup("Python").uri == "esco:py"

    def test_turkish_goes_through_the_synonym_list(self) -> None:
        asked = []

        def fetch(text: str) -> dict:
            asked.append(text)
            return {}

        EscoClient(None, fetch=fetch).lookup("Makine öğrenmesi")
        assert asked == ["machine learning"]

    def test_answers_are_kept(self, tmp_path) -> None:
        calls = []

        def fetch(text: str) -> dict:
            calls.append(text)
            return esco_hit("esco:git", "Git")

        path = tmp_path / "esco.json"
        EscoClient(path, fetch=fetch).lookup("Git")
        assert EscoClient(path, fetch=fetch).lookup("git").uri == "esco:git"
        assert calls == ["git"]

    def test_an_outage_is_not_remembered_as_no_such_skill(self, tmp_path) -> None:
        def down(text: str) -> dict:
            raise OSError("down")

        path = tmp_path / "esco.json"
        with pytest.raises(OSError):
            EscoClient(path, fetch=down).lookup("Git")
        assert not path.exists()

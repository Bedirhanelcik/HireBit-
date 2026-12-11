"""The tool definitions.

The same server works for the project's own agents (over stdio, see
`cvai.mcp_client`) and for any other MCP client such as Claude Desktop. The
descriptions are written for a model that has never seen this project.

Reasoning stays with the agents. A tool here fetches, reads or computes, and
gives the same answer to the same question.
"""

from __future__ import annotations

import base64
import binascii
from typing import Annotated, Any

from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field

from cvai import jobs
from cvai.contracts.job import StructuredJob
from cvai.mcp_server.services import Services
from cvai.resume.extraction import ExtractionError, extract_document
from cvai.scoring.match import ScorableResume
from cvai.scoring.skills import mentions_skill

INSTRUCTIONS = (
    "Tools for writing resumes and matching them to jobs, in Turkish and English. "
    "The job listings are simulated and their companies are fictional."
)


def _read(filename: str, content_base64: str, vocabulary: list[str]) -> dict[str, Any]:
    """File to text. A file that cannot be read is an answer, not a crash."""
    try:
        document = extract_document(base64.b64decode(content_base64, validate=True), filename)
    except (binascii.Error, ValueError):
        return {"error": {"code": "invalid_encoding", "message": "The file was not valid base64."}}
    except ExtractionError as exc:
        return {"error": {"code": exc.code, "message": exc.message}}
    mentioned = [name for name in vocabulary if mentions_skill(name, document.text)]
    return {**document.as_dict(), "skills_mentioned": mentioned}


def create_server(services: Services | None = None) -> MCPServer:
    services = services or Services()
    server = MCPServer("cvai-tools", instructions=INSTRUCTIONS, log_level="WARNING")

    @server.tool()
    def rag_search(
        query: Annotated[str, Field(min_length=1, max_length=500)],
        top_k: Annotated[int, Field(ge=1, le=10)] = 5,
    ) -> dict[str, Any]:
        """Search the career guide: resume writing, ATS behaviour, describing
        competencies, skills by sector. Returns passages with their source."""
        result = services.rag.retrieve(query, top_k=top_k)
        return {"passages": [vars(passage) for passage in result.passages]}

    @server.tool()
    def parse_resume(filename: str, content_base64: str) -> dict[str, Any]:
        """Read a resume file (PDF, DOCX, TXT or MD) into text, with its page
        and word count and the well-known skills it mentions."""
        return _read(filename, content_base64, services.vocabulary())

    @server.tool()
    def parse_job(filename: str, content_base64: str) -> dict[str, Any]:
        """Read a job posting file (PDF, DOCX, TXT or MD) into text, with its
        page and word count and the well-known skills it mentions."""
        return _read(filename, content_base64, services.vocabulary())

    @server.tool()
    def score_match(
        resume: ScorableResume,
        jobs: Annotated[list[StructuredJob], Field(min_length=1, max_length=60)],
    ) -> dict[str, Any]:
        """Compute how well a resume fits each job, 0 to 100, with the full
        breakdown. Deterministic, no language model. The resume input has no
        field for a name, age, gender or address, so none can affect a score."""
        return {"scores": [score.as_dict() for score in services.score(resume, jobs)]}

    @server.tool()
    def esco_lookup(
        skills: Annotated[list[str], Field(min_length=1, max_length=40)],
    ) -> dict[str, Any]:
        """Find skill names in ESCO, the EU skills taxonomy. Gives the official
        name, URI and description, or null when ESCO has no such skill."""
        try:
            found = services.esco.lookup_many(skills)
        except OSError as exc:
            raise ToolError("ESCO cannot be reached right now.") from exc
        return {"skills": {n: s.model_dump() if s else None for n, s in found.items()}}

    @server.tool()
    def list_jobs(
        query: Annotated[str | None, Field(max_length=500)] = None,
        job_id: str | None = None,
        limit: Annotated[int, Field(ge=1, le=60)] = 30,
    ) -> dict[str, Any]:
        """List simulated job postings with their fictional companies. Give
        `query` for a keyword search or `job_id` for one posting."""
        if job_id:
            one = services.catalog.get(job_id)
            found = [one] if one else []
        else:
            found = services.catalog.all()
            if query:
                found = jobs_search(found, query)
        return {"jobs": [item.model_dump(mode="json") for item in found[:limit]]}

    return server


#: `score_match` has a parameter called `jobs`, so the module needs another name.
jobs_search = jobs.search

<div align="center">

# HireBit

**A multi-agent AI system that rewrites resumes truthfully and simulates ATS screening.**

[![ci](https://github.com/Bedirhanelcik/HireBit-/actions/workflows/ci.yml/badge.svg)](https://github.com/Bedirhanelcik/HireBit-/actions/workflows/ci.yml)
[![Live site](https://img.shields.io/badge/live-hire--bit.vercel.app-7c3aed)](https://hire-bit.vercel.app)
![Python](https://img.shields.io/badge/python-3.11-3776ab)
![LangGraph](https://img.shields.io/badge/LangGraph-multi--agent-1c3c3c)
![Cost](https://img.shields.io/badge/cost-free%20tier%20only-2ea44f)

[Live site](https://hire-bit.vercel.app) ·
[Videos](#videos) ·
[Architecture](#architecture) ·
[Results](#results) ·
[Run it locally](#run-it-locally) ·
[Tests](#tests)

<img src="docs/screenshots/01_site_anasayfa.png" alt="HireBit landing page" width="85%">

</div>

Applicant Tracking Systems screen resumes before a person reads them, and students and new
graduates rarely learn why they were rejected. HireBit helps them in Turkish and English: it
tailors a resume to a posting, scores it with explanations and lists the skills that are still
missing. It **never adds experience, education or skills the user did not give**: a Critic agent
removes any claim that cannot be traced back to the user's own facts.

SENG360 Agentic AI, Assignment Part 2 · Bedirhan Elçik

## Videos

| How HireBit works (7 min) | Future work: HireBit x GencIS (2.5 min) |
|:---:|:---:|
| [<img src="docs/videos/HireBit_Tanitim_Video_thumb.jpg" alt="HireBit demo video" width="100%">](docs/videos/HireBit_Tanitim_Video_ENG_Subtitles.mp4) | [<img src="docs/videos/FUTUREWORK_thumb.jpg" alt="Future work video" width="100%">](docs/videos/FUTUREWORK_HireBit_x_GencIS_ENG.mp4) |
| ▶ [Watch](docs/videos/HireBit_Tanitim_Video_ENG_Subtitles.mp4) · Turkish voice, English subtitles | ▶ [Watch](docs/videos/FUTUREWORK_HireBit_x_GencIS_ENG.mp4) · English |

## What it does

| | |
|---|---|
| **Tailor a resume to a posting** | Reads the resume and the posting, rewrites the resume from the user's facts, shows scores before and after |
| **ATS simulation** | Ranks 30 fictional postings by a match score computed in code, skill by skill |
| **Conversational resume** | Builds a resume from a chat; the Critic removes unsupported sentences |
| **First resume** | A short scenario game for students without experience; every competency needs the user's yes |
| **Monitoring panel** | Every measure with its sample size, live agent traces, system health and the log analyser |

<table>
<tr>
<td><img src="docs/screenshots/04b_ilana_gore_puanlar.png" alt="Scores before and after tailoring"></td>
<td><img src="docs/screenshots/07_ats_asistan.png" alt="ATS assistant"></td>
</tr>
<tr>
<td align="center"><sub>Scores before and after tailoring</sub></td>
<td align="center"><sub>ATS simulation with the assistant</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/13_panel_olcumler.png" alt="Monitoring panel, measurements"></td>
<td><img src="docs/screenshots/16_canli_coklu_ajan_izi.png" alt="Live multi-agent trace"></td>
</tr>
<tr>
<td align="center"><sub>Monitoring panel: measures and sample sizes</sub></td>
<td align="center"><sub>Live trace: the plan runs in three stages</sub></td>
</tr>
</table>

## Architecture

```mermaid
graph LR
  U[Web site: web/] -->|/api| W[Next.js route handlers]
  W -->|Bearer token| R[POST /v1/run]
  R --> O[Orchestrator<br/>router + staged plan]
  O --> S1[Resume] & S2[Job] & S3[Matching] & S4[Career advisor] & S5[Interview] & S6[Knowledge]
  O --> WC[Writer ⇄ Critic<br/>subgraph, ≤2 rounds]
  S1 & S2 & S3 & S6 & WC -->|MCP stdio| T[MCP server<br/>6 tools]
  T --> E[(ESCO API)] & DB[(Supabase)] & V[(Chroma + BM25)]
  O & WC --> G[Gemini free tier]
  O --> M[(Memory: PostgresSaver,<br/>PostgresStore + pgvector)]
  P[panel/] -->|monitors| R
```

A master agent (the Orchestrator) reads a free-text request, picks the capabilities it needs,
adds their dependencies and runs the specialists in parallel stages with LangGraph `Send`.
Eleven agents in total; the run graph generated from the code is in [docs/graph.md](docs/graph.md).

| Part | How |
|---|---|
| Multi-agent | LangGraph `StateGraph`: Orchestrator, Resume, Job, Matching, Writer, Critic, Interview, Career advisor, Knowledge, Memory, Log analyser |
| LLM | Gemini free tier (`gemini-3.5-flash-lite`, fallback `gemini-3.1-flash-lite`); every agent returns a Pydantic-validated schema |
| RAG | 45 career guides; Chroma (Gemini embeddings) + BM25 fused with Reciprocal Rank Fusion; the Knowledge agent decides whether to search and rewrites the query |
| MCP | Own server with 6 tools (`rag_search`, `parse_resume`, `parse_job`, `score_match`, `esco_lookup`, `list_jobs`); agents reach tools only through MCP |
| APIs | ESCO skills taxonomy, Supabase, own FastAPI endpoints |
| Memory | Short-term, persistent checkpoints, semantic (pgvector), episodic, procedural (versioned prompts) |
| Learning | Lessons from episodic memory, prompt versions promoted only by a one-sided paired Wilcoxon gate (p < 0.05), router corrections |
| Self-repair | A log analyser finds faults in logs and live checks; the system pauses a failing model, fails fast offline and saves quota |

## Results

Every number comes from `ai-service/eval/results/*.json`; the charts are in [docs/figures/](docs/figures/).

| Measure | Result |
|---|---|
| Router accuracy, 50 requests (TR + EN) | 0.98 |
| Writer prompt v1 → v3, writing score /100 | 43.6 → 91.0, p = 4 × 10⁻⁵ |
| Knowledge prompt v1 → v2, expected guide cited | 0.60 → 0.95, p = 0.004 |
| Critic: unsupported claims per claim | 0.0058 → 0, also under pressure requests |
| ATS score vs human ratings, Spearman ρ | 0.78 [0.66, 0.85] |
| Fairness: name, gender, age, address swapped | 0 of 6,600 scores changed |
| Memory agent precision / recall | 0.89 / 0.89; 0 of 7 sensitive items kept |
| Log analyser, injected faults found (low / mid / high) | 66% / 90% / 99% |

<p align="center"><img src="docs/figures/en/ogrenme_kapilari.png" alt="Learning gate results" width="85%"></p>

## Repository

| Folder | Content |
|---|---|
| [`ai-service/`](ai-service/) | Python backend: orchestrator, agents, RAG, MCP server, API, evaluation (`src/cvai/`) |
| [`ai-service/eval/`](ai-service/eval/) | Datasets, measured results and the prompt evaluation tool |
| [`web/`](web/) | Web site (Next.js + Supabase) |
| [`panel/`](panel/) | Monitoring and measurement panel (Next.js) |
| [`docs/`](docs/) | Run graph, charts, screenshots, videos |

How AI tools were used in development: [AI_USAGE.md](AI_USAGE.md).

## Run it locally

Requirements: Python 3.11+, [uv](https://docs.astral.sh/uv/), Node.js 24+, a free Gemini API key
and a Supabase project. Copy the templates and fill them in; real values never go into git.

| Template | Copy to |
|---|---|
| `ai-service/.env.example` | `ai-service/.env` |
| `web/.env.example` | `web/.env.local` |
| `panel/.env.example` | `panel/.env.local` (optional; without it the panel runs in demo mode) |

```bash
# 1) Backend: http://localhost:8000
cd ai-service
uv sync --no-editable
cp -r index/chroma data/chroma   # knowledge base, first run only
uv run --no-editable uvicorn --app-dir src cvai.api.main:app --port 8000

# 2) Web site: http://localhost:3000
cd web && npm install && npm run dev

# 3) Panel: http://localhost:3001
cd panel && npm install && npm run dev -- --port 3001
```

For the panel's live mode set `DEMO_MODE=false` and `AGENT_API_URL=http://localhost:8000/rag`
in `panel/.env.local`.

> `--no-editable` matters on Windows when the project path contains non-ASCII characters.

## Tests

```bash
cd ai-service && uv run --no-editable pytest                    # backend
cd ai-service && uv run --no-editable pytest eval/promptevals   # evaluation tool
cd web && npm test
cd panel && npm test
```

These tests are free and make no AI calls; CI runs them on every push. `npm run test:db` in
`web/` needs a real Supabase database. To try the agent team once with the real model (uses
Gemini quota, fictional data): `cd ai-service && uv run --no-editable python scripts/run_smoke.py match`.

## Deployment (free)

| Part | Where | Root | Note |
|---|---|---|---|
| AI service | Render (free, Docker) | `ai-service/` | Blueprint in [`render.yaml`](render.yaml); the knowledge base is in the image |
| Web site | Vercel | `web/` | Variables in `web/.env.example` |
| Panel | Vercel | `panel/` | Read-only demo when `DEMO_MODE` is empty |

The free Render service sleeps when idle, so the first request can take about a minute. Usage
limits apply only in production: `CVAI_VISITOR_REQUESTS_PER_DAY=15`,
`CVAI_TOTAL_REQUESTS_PER_DAY=250` (0 = off); on Vercel `AI_SERVICE_TIMEOUT_MS=55000` is
recommended (function limit 60 s).

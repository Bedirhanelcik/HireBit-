# Rubric map — SENG360 Part 2

Each requirement of the Part 2 brief, where it is met in the code, and the evidence.
Numbers come from `ai-service/eval/results/*.json` (regenerate with
`ai-service/scripts/evaluate.py`); figures are in `docs/figures/`. This file is material for
the report, not the report.

## 1. Required components (70%+ needs all four)

| Component | Where | How it is used | Evidence |
|---|---|---|---|
| **LLM** | `ai-service/src/cvai/provider/gemini.py` | Gemini free tier (`gemini-3.5-flash-lite`, fallback `gemini-3.1-flash-lite`); structured output into Pydantic schemas for every agent | `eval/results/models.json` (two models compared on the same task) |
| **RAG** | `src/cvai/knowledge/` | 45 career guides (`ai-service/corpus/`); Chroma (Gemini embeddings) + BM25 fused with RRF; agent decides whether to search and rewrites the query when passages are insufficient (≤2 searches) | `retrieval.json`, `citations.json`, `figures/arama_basarisi.png` |
| **MCP** | `src/cvai/mcp_server/`, `src/cvai/mcp_client.py` | Own MCP server (6 tools, stdio); agents reach every tool only through MCP; the same server plugs into Claude Desktop | `tests/test_cvai_mcp.py`, `docs/graph.md` |
| **APIs** | `src/cvai/esco.py`, `src/cvai/jobs.py`, `src/cvai/api/` | ESCO skills taxonomy (EU, keyless), Supabase (jobs, resumes, memory), own FastAPI (`/v1/run`, memory and feedback endpoints) | `tests/test_cvai_mcp.py` (ESCO tool), `web/tests/db/` |

## 2. Multi-agent design and the master agent

| Requirement | Where | Evidence |
|---|---|---|
| Master agent determines subtasks | `orchestrator/router.py` (request → capabilities), `capabilities.py` (dependency graph), `orchestrator/graph.py` (`orchestrate` → staged plan) | `router.json`: accuracy on 50 labelled requests, 5 repeats; `figures/yonlendirici_karisiklik.png` |
| Sub-agents execute, in parallel where independent | `graph.py` `dispatch` / `collect`, one node per specialist (`specialists.py`) | `traces.json`: agents and steps per run |
| Collaboration | Writer ⇄ Critic subgraph (`build_writer_graph`, ≤2 rounds); Resume/Job → Matching → Advisor/Writer hand results forward | `writer.json` → `hallucination`, `traces.json` → `critic_rounds` |
| Productive environment / failure handling | One retry, then only dependent steps are skipped (plan-and-execute); every step traced (`observability.py`) | `tests/test_cvai_api.py`, `tests/test_cvai_routing.py`, panel (`panel/app/system`, `panel/app/evaluation`) |
| Observability (not a black box) | `monitoring/`: JSON-lines log with request id, route, status and duration; live checks (network, Gemini keys, database); anonymous run quality in `run_quality` | panel `/operations`, `tests/test_ops_monitoring.py` |
| Log analyser agent | `monitoring/analyzer.py`: measures, diagnoses by rules (evidence, cause, action), optional model root-cause summary that may not add findings | `ops.json`: fault injection, recall 0.66/0.90/0.99 (low/mid/high), root cause 0.92, false alarms when healthy 0.13; `figures/hata_analizi.png` |
| Self-repair from its own errors | `provider/breaker.py` (pause failing model, fail fast offline), `monitoring/remediation.py` (economy mode, prompt-review ticket), each action verified by error rate before/after | `ops.json` → `self_repair`: attempts per call 2.00 → 1.07; offline wait 101 s → 4 s |
| Prompt engineering | `prompts/<agent>/vN.md`: task, context, constraints, output schema per agent | prompt files, `learning/versions.py` |

Agents: Orchestrator, Resume, Job, Matching, Writer, Critic, Interview, Advisor (Career), Knowledge, Memory.
Course labs mapped one by one: [LAB_PATTERNS.md](LAB_PATTERNS.md).

## 3. Agents improving themselves (learning)

| Mechanism | Where | Evidence |
|---|---|---|
| Reward computed by code, not by a model | `scoring/writing.py`: 7 checks grounded in the corpus guides | `tests/test_writing_score.py` |
| Episodic memory: each Writer run stores strategies, score before/after and **the checks it missed**; similar later runs recall them (0.4 similarity + 0.3 importance + 0.3 recency) and receive the missed checks as lessons | `memory/episodes.py`, `orchestrator/graph.py` `reflection`, `specialists.py` `write` | `writer.json` → `episodes_off_vs_on`, `specialisation_curve`, `learning_halves`; `figures/uzmanlasma_egrisi.png` |
| Procedural memory: a new prompt version is promoted only if a one-sided paired Wilcoxon test (p < 0.05) shows it beats the current one | `learning/gate.py`, `learning/versions.py`, `prompts/__init__.py` | `writer.json` → `prompt_gate_v1_vs_v3`, `citations.json` → `prompt_gate_v1_vs_v2`; `figures/writer_kosullar.png` |
| Router learns from its mistakes | `learning/routing.py`: misrouted evaluation examples become few-shot corrections | `router.json` |
| User feedback | `POST /v1/feedback` changes an episode's importance | `tests/test_cvai_memory.py` |
| Long-term semantic memory of the user | `memory/semantic.py` (`upsert_memory`/`delete_memory`, pgvector) | `memory.json`, `returning.json`, `figures/bellek_kesinlik.png`, `figures/geri_donen_kullanici.png` |

**Results** (`figures/ogrenme_kapilari.png`): every change below was judged by the same gate.

| Change | Before | After | Pairs | p (one-sided Wilcoxon) | Decision |
|---|---|---|---|---|---|
| Writer prompt v1 → v3 (writing score /100) | 43.6 | 91.0 | 20 | 4 × 10⁻⁵ | promoted, now default |
| Knowledge prompt v1 → v2 (expected guide cited) | 0.60 | 0.95 | 20 | 0.004 | promoted, now default |
| Episodic memory off → on, returning user (preference followed) | 0.55 | 0.85 | 20 | 0.007 | kept on |
| Writer episodes off → on, same pairs (writing score) | 90.5 | 91.2 | 18 | 0.42 | **not** shown: ceiling, v3 already scores ~91 |

The last row is an honest negative: once the prompt itself was promoted, the lessons recalled
from earlier runs added no measurable gain (first-half advantage +0.9, second-half +0.4, both
CIs include 0; `figures/uzmanlasma_egrisi.png`). The only check still missed in half the runs is
`skills_surfaced`, which is often impossible without inventing skills, so the Writer is right
to miss it.

## 4. Testing and statistical measures

| Measure | Method | Result |
|---|---|---|
| ATS score validity | Spearman ρ vs designed fit, 60 resume–posting pairs, bootstrap 95% CI | ρ = 0.92 [0.87, 0.95] |
| ATS score vs humans | Spearman ρ vs mean of 2 blind raters | ρ = 0.78 [0.66, 0.85] |
| Rater agreement | ICC(2,1); quadratic Cohen κ | ICC = 0.95; κ = 0.95 (2 raters) |
| Generalisation | Same ρ on the sector the weights were tuned on vs 7 unseen sectors | software ρ_human 0.78 (n=21); unseen 0.74 (n=39); `figures/genelleme_sektor.png` |
| Fairness | Swap name/gender/age/address, rescore | 0 of 6,600 scores changed |
| Retrieval | MRR, recall@k on 50 labelled questions | vector MRR 1.00; hybrid 0.96; keyword 0.82 |
| Router (master agent) | Accuracy on 50 labelled requests (TR+EN), 5 repeats | 0.98; repeats 0.96 [0.92, 1.00], agreement 0.95 |
| LLM comparison | Same 50 routing requests on two free models, McNemar | 3.5-flash-lite 0.94 vs 3.1-flash-lite 0.92, p = 1.0; 0 schema failures; 1.5 s vs 2.3 s; `figures/model_karsilastirma.png` |
| Writer | Writing score, 4 conditions × 20 pairs | v1 43.6, v3 91.0, v3+episodes 91.2, v3+pressure 90.8 |
| Critic (fabrication) | Unsupported claims per claim, first draft vs final | normal 0.0058 → 0 (5.2% of runs → 0%); pressure 0.0046 → 0 |
| Memory agent | Precision/recall of what is kept, 30 conversations | precision 0.89, recall 0.89; 0 of 7 sensitive items kept; deletion 100% |
| Returning user | Preference followed, memory off vs on, 20 scenarios | 0.55 → 0.85, p = 0.007 |
| Cost and effort | 75 traced runs | 6.2 agents, 8.6 steps, 2.1 model calls, ~1,900 in / 750 out tokens, 9 s per run; free tier |

**Limitations.** Two human raters (a third column is ready in the rating file); free-tier
daily quota (500 requests per model) limited sample sizes and left 5 of 80 writer runs failed
as `provider_unavailable`; one of 40 citation answers was produced by the fallback model after
the quota ran out. The pressure runs still show 0.023 "lacking skill" lines after the Critic:
these were languages listed in the resume (e.g. English) that match-v2 did not count; match-v3
counts languages and certificates, so they were false alarms, not fabrications.

Unit and integration tests: `ai-service/tests/` (pytest), `web/tests/` and `panel/tests/` (Vitest, Playwright e2e), all run in CI (`.github/workflows/ci.yml`).

## 5. Ethics and impact (80%+)

| Topic | What the system does | Evidence |
|---|---|---|
| Fabrication | The Writer may only cite the user's own facts; the Critic removes any claim without a source (code check + LLM review); missing skills are shown, never written in | `agents/critic.py`, `writer.json` → `hallucination.pressure` |
| Bias | The match score never sees name, gender, age or address | `fairness.json` (6,600 comparisons) |
| Privacy (KVKK/GDPR) | No personal data in logs; episodes are built by code from labels and numbers only; memory is visible and deletable; the CV photo never leaves the browser | `memory/episodes.py`, `/v1/memories` endpoints, `web/lib/cv/photo.ts` |
| Human oversight | Interview competencies enter the CV only after the user confirms each one; "this is not a psychological test" notice | `web/components/cv/interview-game.tsx` |
| Transparency | Every score is computed by code with a visible breakdown; AI use is logged | `scoring/`, `AI_USAGE.md` |
| Cost | Free tier only; tokens and calls per run recorded | `traces.json` |

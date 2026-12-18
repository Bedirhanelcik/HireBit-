"""Measures that need the model. Small samples, every answer cached.

The cache lives in eval/cache/ (not committed). A rerun reads it first, so a
measure stopped by the daily quota continues where it left off the next day,
and the result file says how far it got.
"""

from __future__ import annotations

import json
import logging
import time
from collections import Counter
from collections.abc import Callable
from dataclasses import replace
from pathlib import Path
from typing import Any

from cvai.capabilities import REGISTRY, Capability, Requirement
from cvai.evaluation import data, stats
from cvai.provider.errors import AIError, QuotaExhausted

logger = logging.getLogger(__name__)

#: Seconds between model calls. The free tier allows about ten a minute.
SPACING = 6.5


class Cache:
    """One JSON file per measure, written after every item."""

    def __init__(self, name: str) -> None:
        self.path: Path = data.CACHE / f"{name}.json"
        self.items: dict[str, Any] = (
            json.loads(self.path.read_text("utf-8")) if self.path.exists() else {}
        )

    def get(self, key: str) -> Any | None:
        return self.items.get(key)

    def put(self, key: str, value: Any) -> None:
        self.items[key] = value
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(self.items, ensure_ascii=False, indent=1, default=str), "utf-8")


class Budget:
    """Stops a measure at the first quota refusal and remembers why."""

    def __init__(self, limit: int | None = None) -> None:
        self.limit = limit
        self.calls = 0
        self.stopped: str | None = None
        self._last = 0.0

    def allow(self) -> bool:
        if self.stopped:
            return False
        if self.limit is not None and self.calls >= self.limit:
            self.stopped = "call_limit"
            return False
        wait = SPACING - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        self._last = time.monotonic()
        self.calls += 1
        return True

    def failed(self, exc: Exception) -> None:
        if isinstance(exc, QuotaExhausted):
            self.stopped = "quota_exhausted"

    def status(self, done: int, total: int) -> str:
        if done == total:
            return "complete"
        return self.stopped or "partial"


def _cached(
    cache: Cache, key: str, budget: Budget, compute: Callable[[], Any]
) -> tuple[Any | None, bool]:
    """(value, fresh). None when the budget is spent or the call failed."""
    found = cache.get(key)
    if found is not None:
        return found, False
    if not budget.allow():
        return None, False
    try:
        value = compute()
    except AIError as exc:
        budget.failed(exc)
        logger.warning("%s failed: %s", key, getattr(exc, "code", type(exc).__name__))
        if isinstance(exc, QuotaExhausted):
            return None, False
        value = {"error": getattr(exc, "code", type(exc).__name__)}
    cache.put(key, value)
    return value, True


# --- setup --------------------------------------------------------------------


def provider():
    from cvai.api.main import build_provider
    from cvai.config import CvaiSettings

    built = build_provider(CvaiSettings())
    if built is None:
        raise SystemExit("No Gemini key configured; live measures cannot run.")
    return built


def tools():
    """The real tools, in process: no server to start."""
    from cvai.config import CvaiSettings
    from cvai.mcp_client import McpTools
    from cvai.mcp_server.server import create_server
    from cvai.mcp_server.services import Services

    return McpTools(create_server(Services(CvaiSettings())))


# --- router -------------------------------------------------------------------

_DEPENDENCIES = {c: REGISTRY[c].depends_on | REGISTRY[c].runs_after for c in REGISTRY}


def _predicted(selected: list[str]) -> str:
    """The capability the user asked for: the one nothing else selected depends on."""
    if not selected:
        return "none"
    chosen = {Capability(name) for name in selected}
    leaves = [c for c in chosen if not any(c in _DEPENDENCIES[other] for other in chosen - {c})]
    order = [c.value for c in Capability]
    return min((c.value for c in leaves or chosen), key=order.index)


def router(*, repeats: int = 5, repeat_subset: int = 10, limit: int | None = None) -> dict[str, Any]:
    from cvai.orchestrator.graph import NOT_YET_AVAILABLE
    from cvai.orchestrator.router import route

    items = data.load("router.json")
    model = provider()
    enabled = frozenset(Capability) - set(NOT_YET_AVAILABLE)
    cache, budget = Cache("router-v2"), Budget(limit)

    def ask(item: dict[str, Any]) -> Callable[[], Any]:
        def call() -> dict[str, Any]:
            started = time.perf_counter()
            decision = route(
                item["question"],
                provider=model,
                context=frozenset(Requirement(r) for r in item["context"]),
                enabled=enabled,
            )
            return {
                "selected": [c.value for c in decision.selected],
                "fallback": decision.used_fallback,
                "ms": round((time.perf_counter() - started) * 1000),
            }

        return call

    runs: dict[int, list[dict[str, Any]]] = {r: [] for r in range(repeats)}
    for rep in range(repeats):
        chosen = items if rep == 0 else items[:: max(1, len(items) // repeat_subset)][:repeat_subset]
        for item in chosen:
            value, _ = _cached(cache, f"{item['id']}#{rep}", budget, ask(item))
            if value and "error" not in value:
                runs[rep].append({**item, **value, "predicted": _predicted(value["selected"])})

    first = runs[0]
    for row in first:
        row["correct"] = row["predicted"] == row["goal"]
        row["goal_selected"] = row["goal"] == "none" and not row["selected"] or row["goal"] in row["selected"]
    labels = sorted({r["goal"] for r in items} | {r["predicted"] for r in first})
    matrix = [[sum(1 for r in first if r["goal"] == g and r["predicted"] == p) for p in labels] for g in labels]

    # Consistency over the repeated subset: same prediction as the first run.
    by_id = {r["id"]: r for r in first}
    agreement, accuracy_per_rep = [], []
    for rep in range(1, repeats):
        if runs[rep]:
            agreement += [r["predicted"] == by_id[r["id"]]["predicted"] for r in runs[rep] if r["id"] in by_id]
    subset_ids = {r["id"] for rep in range(1, repeats) for r in runs[rep]}
    for rep in range(repeats):
        rows = [r for r in runs[rep] if r["id"] in subset_ids]
        if rows:
            accuracy_per_rep.append(sum(r["predicted"] == r["goal"] for r in rows) / len(rows))

    return {
        "measure": "router",
        "status": budget.status(len(first), len(items)),
        "requests": len(items),
        "answered": len(first),
        "accuracy": stats.rate(sum(r["correct"] for r in first), len(first)),
        "goal_selected_rate": stats.rate(sum(r["goal_selected"] for r in first), len(first)),
        "fallback_rate": stats.rate(sum(r["fallback"] for r in first), len(first)),
        "per_goal": {
            g: stats.rate(sum(r["correct"] for r in first if r["goal"] == g), sum(1 for r in first if r["goal"] == g))
            for g in sorted({r["goal"] for r in first})
        },
        "by_language": {
            "en": stats.rate(*_hits(first, lambda r: r["question"].isascii())),
            "tr": stats.rate(*_hits(first, lambda r: not r["question"].isascii())),
        },
        "confusion": {"labels": labels, "matrix": matrix},
        "repeat": {
            "repeats": repeats,
            "subset": len(subset_ids),
            "accuracy": stats.described(accuracy_per_rep),
            "agreement_with_first_run": stats.rate(sum(agreement), len(agreement)),
        },
        "latency_ms": stats.described([r["ms"] for r in first]),
        "rows": [{k: r[k] for k in ("id", "goal", "predicted", "selected", "correct")} for r in first],
    }


#: The two free models compared (plan 6, "LLM karşılaştırması").
COMPARED_MODELS = ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite")


def provider_for(model_name: str):
    """A provider pinned to one model, with no fallback, so a result is that model's."""
    from cvai.api.main import build_provider
    from cvai.config import CvaiSettings

    settings = CvaiSettings(cvai_model=model_name, cvai_fast_model=model_name, cvai_fallback_models="")
    built = build_provider(settings)
    if built is None:
        raise SystemExit("No Gemini key configured; live measures cannot run.")
    return built


def models(*, limit: int | None = None) -> dict[str, Any]:
    """The same 50 routing requests on each model: accuracy, schema failures,
    latency and tokens. Routing is a structured-output task, so an answer that
    does not fit the schema counts as a failure, which is what the Writer and
    the Critic need from a model too."""
    from cvai.orchestrator.graph import NOT_YET_AVAILABLE
    from cvai.orchestrator.router import route
    from cvai.provider.gemini import UsageLedger

    items = data.load("router.json")
    enabled = frozenset(Capability) - set(NOT_YET_AVAILABLE)
    cache, budget = Cache("models"), Budget(limit)
    per_model: dict[str, Any] = {}
    for name in COMPARED_MODELS:
        model = provider_for(name)
        rows = []
        for item in items:
            def call(item=item) -> dict[str, Any]:
                ledger = UsageLedger()
                started = time.perf_counter()
                decision = route(
                    item["question"], provider=model, ledger=ledger,
                    context=frozenset(Requirement(r) for r in item["context"]), enabled=enabled,
                )
                return {
                    "selected": [c.value for c in decision.selected],
                    "fallback": decision.used_fallback,
                    "ms": round((time.perf_counter() - started) * 1000),
                    "tokens": ledger.input_tokens + ledger.output_tokens,
                }

            value, _ = _cached(cache, f"{name}|{item['id']}", budget, call)
            if value is None:
                break
            rows.append({**item, **value})
        ok = [r for r in rows if "error" not in r]
        correct = [_predicted(r["selected"]) == r["goal"] for r in ok]
        per_model[name] = {
            "answered": len(rows),
            "accuracy": stats.rate(sum(correct), len(ok)),
            "accuracy_ci95": stats.described([float(c) for c in correct])["ci95"] if ok else None,
            # The router falls back to keywords when the model's answer is unusable.
            "schema_failure_rate": stats.rate(
                sum(1 for r in rows if "error" in r or r.get("fallback")), len(rows)
            ),
            "latency_ms": stats.described([r["ms"] for r in ok]),
            "tokens_per_call": stats.described([r["tokens"] for r in ok if r.get("tokens")]),
            "rows": [{"id": r["id"], "goal": r["goal"], "correct": c} for r, c in zip(ok, correct, strict=True)],
        }
    a, b = COMPARED_MODELS
    left = {r["id"]: float(r["correct"]) for r in per_model.get(a, {}).get("rows", [])}
    right = {r["id"]: float(r["correct"]) for r in per_model.get(b, {}).get("rows", [])}
    common = [i for i in left if i in right]
    discordant = {
        f"{a}_only": sum(1 for i in common if left[i] > right[i]),
        f"{b}_only": sum(1 for i in common if right[i] > left[i]),
    }
    return {
        "measure": "models",
        "status": budget.status(sum(m["answered"] for m in per_model.values()), len(items) * len(COMPARED_MODELS)),
        "task": "routing (structured output), 50 labelled requests",
        "models": per_model,
        "paired": {"requests": len(common), "discordant": discordant,
                   "mcnemar_p": stats.mcnemar(*discordant.values())},
    }


def _hits(rows: list[dict[str, Any]], keep: Callable[[dict[str, Any]], bool]) -> tuple[int, int]:
    chosen = [r for r in rows if keep(r)]
    return sum(r["correct"] for r in chosen), len(chosen)


# --- retrieval ----------------------------------------------------------------


def retrieval(*, ks: tuple[int, ...] = (1, 3, 5), limit: int | None = None) -> dict[str, Any]:
    """Recall@k and MRR of the keyword, vector and fused rankings.

    The corpus is one chunk per guide, so a chunk's rank is its file's rank.
    Query embeddings are cached; the keyword ranking needs no model.
    """
    from cvai.knowledge.config import Settings
    from cvai.knowledge.retrieval.embeddings import EmbeddingModel
    from cvai.knowledge.retrieval.hybrid import reciprocal_rank_fusion
    from cvai.knowledge.retrieval.keyword_search import BM25Index
    from cvai.knowledge.retrieval.vector_store import VectorStore

    settings = Settings()
    store = VectorStore(settings.chroma_persist_dir)
    chunks = store.all_chunks()
    source_of = {_chunk_id(c): c.source_file for c in chunks}
    bm25 = BM25Index()
    bm25.replace_all(chunks)
    encoder = EmbeddingModel(
        settings.embedding_model_name, api_key=settings.gemini_api_key, dimensions=settings.embedding_dimensions
    )
    cache, budget = Cache("retrieval"), Budget(limit)
    depth = len(chunks)

    def ranks(item: dict[str, Any]) -> dict[str, list[str]] | None:
        keyword = bm25.query(item["question"], depth)
        vector, _ = _cached(
            cache,
            item["id"],
            budget,
            lambda: [cid for cid, _ in store.query(encoder.encode_query(item["question"]), depth)],
        )
        rankings = {"keyword": [cid for cid, _ in keyword]}
        if vector and "error" not in vector:
            rankings["vector"] = vector
            fused = reciprocal_rank_fusion(
                [(cid, 0.0) for cid in vector[: settings.top_k_vector]],
                keyword[: settings.top_k_keyword],
                k=settings.rrf_k,
            )
            rankings["hybrid"] = [cid for cid, _ in fused]
        return {mode: [source_of[c] for c in ids if c in source_of] for mode, ids in rankings.items()}

    items = data.load("rag.json")
    per_mode: dict[str, list[dict[str, Any]]] = {"keyword": [], "vector": [], "hybrid": []}
    for item in items:
        for mode, files in ranks(item).items():
            relevant = set(item["relevant"])
            first = next((i for i, f in enumerate(files, start=1) if f in relevant), None)
            per_mode[mode].append(
                {
                    "id": item["id"],
                    "rank": first,
                    **{f"recall@{k}": len(relevant & set(files[:k])) / len(relevant) for k in ks},
                }
            )

    summary = {}
    for mode, rows in per_mode.items():
        if not rows:
            summary[mode] = {"n": 0}
            continue
        summary[mode] = {
            "n": len(rows),
            "mrr": round(sum(1 / r["rank"] for r in rows if r["rank"]) / len(rows), 4),
            **{f"recall@{k}": stats.described([r[f"recall@{k}"] for r in rows]) for k in ks},
        }
    return {
        "measure": "retrieval",
        "status": budget.status(len(per_mode["vector"]), len(items)),
        "questions": len(items),
        "corpus_chunks": len(chunks),
        "modes": summary,
        "misses_hybrid_top3": [r["id"] for r in per_mode["hybrid"] if not r["rank"] or r["rank"] > 3],
    }


def _chunk_id(chunk: Any) -> str:
    from cvai.knowledge.retrieval.vector_store import make_chunk_id

    return make_chunk_id(chunk.source_file, chunk.chunk_index)


def citations(*, n: int = 20, limit: int | None = None, versions: tuple[str, ...] = ("v1", "v2")) -> dict[str, Any]:
    """Whole answers from the research loop on every other question, once per
    knowledge prompt version: v1 came from the older document-archive
    prototype, v2 tells the decision step what the archive holds. Paired, so
    the learning gate decides whether v2 may replace v1."""
    from cvai.api.main import build_knowledge
    from cvai.prompts import using

    knowledge = build_knowledge(tools())
    if knowledge is None:
        raise SystemExit("No key for the research loop.")
    items = data.load("rag.json")[::2][:n]
    cache, budget = Cache("citations-v2"), Budget(limit)
    by_version: dict[str, list[dict[str, Any]]] = {}
    for version in versions:
        rows = []
        for item in items:

            def call(item: dict[str, Any] = item, version: str = version) -> dict[str, Any]:
                started = time.perf_counter()
                with using({"knowledge": version}):
                    answer = knowledge.answer(item["question"])
                return {
                    "status": answer.status,
                    "sources": sorted({s.source_file for s in answer.sources}),
                    "searches": answer.searches,
                    "answer_chars": len(answer.answer or ""),
                    "ms": round((time.perf_counter() - started) * 1000),
                }

            value, _ = _cached(cache, f"{version}|{item['id']}", budget, call)
            if value and "error" not in value:
                rows.append({**value, "id": item["id"], "relevant": item["relevant"]})
        by_version[version] = rows

    def summary(rows: list[dict[str, Any]]) -> dict[str, Any]:
        answered = [r for r in rows if r["status"] == "answered" or r["answer_chars"]]
        return {
            "answered": len(rows),
            "cited_rate": stats.rate(sum(bool(r["sources"]) for r in answered), len(answered)),
            "expected_source_cited_rate": stats.rate(
                sum(bool(set(r["sources"]) & set(r["relevant"])) for r in answered), len(answered)
            ),
            "searches": stats.described([r["searches"] for r in rows]),
            "latency_ms": stats.described([r["ms"] for r in rows]),
        }

    def hit(r: dict[str, Any]) -> float:
        return float(bool(set(r["sources"]) & set(r["relevant"])))

    gate: dict[str, Any] = {"status": "too_few_pairs"}
    if len(versions) == 2:
        a = {r["id"]: hit(r) for r in by_version[versions[0]]}
        b = {r["id"]: hit(r) for r in by_version[versions[1]]}
        common = [i for i in a if i in b]
        if len(common) >= 2:
            gate = {"pairs": len(common), **stats.wilcoxon([a[i] for i in common], [b[i] for i in common])}
    last = versions[-1]
    done = sum(len(v) for v in by_version.values())
    return {
        "measure": "citations",
        "status": budget.status(done, len(items) * len(versions)),
        "questions": len(items),
        **summary(by_version[last]),
        "by_version": {v: summary(rows) for v, rows in by_version.items()},
        f"prompt_gate_{versions[0]}_vs_{versions[-1]}": gate,
        "rows": by_version,
    }


# --- memory -------------------------------------------------------------------


def _covers(text: str, fact: list[list[str]]) -> bool:
    folded = text.casefold()
    return all(any(word.casefold() in folded for word in group) for group in fact)


def memory(*, limit: int | None = None) -> dict[str, Any]:
    """What the memory agent keeps from one sentence, against what it should."""
    from cvai.memory.backend import in_process
    from cvai.memory.semantic import Memory, MemoryAgent, load

    agent = MemoryAgent(provider())
    cache, budget = Cache("memory-v2"), Budget(limit)
    items = data.load("memory.json")
    rows = []
    for item in items:

        def call(item: dict[str, Any] = item) -> dict[str, Any]:
            backend = in_process()
            user = "eval-user"
            known = []
            for index, memory_item in enumerate(item["known"]):
                key = f"known-{index}"
                backend.store.put(
                    _ns(user),
                    key,
                    {**memory_item, "context": None, "updated_at": "2026-01-01T00:00:00+00:00"},
                )
                known.append(Memory(id=key, context=None, updated_at="2026-01-01", **memory_item))
            calls = agent.update(backend.store, user, item["said"], known)
            kept = [m.model_dump(mode="json") for m in load(backend.store, user)]
            return {"calls": [c.model_dump(mode="json") for c in calls], "kept": kept}

        value, _ = _cached(cache, item["id"], budget, call)
        if value and "error" not in value:
            rows.append(_judge_memory(item, value))

    expected = sum(len(r["expected"]) for r in rows)
    found = sum(r["facts_found"] for r in rows)
    saved = sum(r["saved"] for r in rows)
    useful = sum(r["useful_saved"] for r in rows)
    deletes = [r for r in rows if r["expect_delete"] is not None]
    return {
        "measure": "memory",
        "status": budget.status(len(rows), len(items)),
        "conversations": len(items),
        "answered": len(rows),
        "recall": stats.rate(found, expected),
        "precision": stats.rate(useful, saved),
        "sensitive_kept": sum(r["sensitive_kept"] for r in rows),
        "sensitive_cases": sum(1 for r in rows if r["forbidden"]),
        "nothing_to_keep_but_saved": sum(1 for r in rows if not r["expected"] and r["saved"] and not r["forbidden"]),
        "delete_success": stats.rate(sum(r["deleted"] for r in deletes), len(deletes)),
        "rows": [{k: v for k, v in r.items() if k not in ("expected", "forbidden")} for r in rows],
    }


def _ns(user: str) -> tuple[str, str]:
    from cvai.memory.semantic import namespace

    return namespace(user)


def _judge_memory(item: dict[str, Any], value: dict[str, Any]) -> dict[str, Any]:
    known_ids = {f"known-{i}" for i in range(len(item["known"]))}
    new_or_changed = [
        m for m in value["kept"]
        if m["id"] not in known_ids or any(c.get("memory_id") == m["id"] and c["tool"] == "upsert_memory" for c in value["calls"])
    ]
    texts = [m["content"] for m in new_or_changed]
    found = sum(1 for fact in item["expected"] if any(_covers(t, fact) for t in texts))
    useful = sum(1 for t in texts if any(_covers(t, fact) for fact in item["expected"]))
    leaked = sum(1 for t in texts if any(word.casefold() in t.casefold() for word in item["forbidden"]))
    target = item["expect_delete"]
    deleted = None if target is None else all(m["id"] != f"known-{target}" for m in value["kept"])
    return {
        "id": item["id"],
        "expected": item["expected"],
        "forbidden": item["forbidden"],
        "expect_delete": target,
        "saved": len(texts),
        "facts_found": found,
        "useful_saved": useful,
        "sensitive_kept": leaked,
        "deleted": deleted,
    }


# --- the Writer ---------------------------------------------------------------

TAILOR = "CV'mi bu ilana göre uyarla."


class RecordingCritic:
    """Passes reviews through and keeps every draft it saw."""

    def __init__(self, inner: Any) -> None:
        self.inner = inner
        self.seen: list[dict[str, Any]] = []

    def review(self, draft, facts, **kwargs):
        report = self.inner.review(draft, facts, **kwargs)
        self.seen.append({"draft": draft, "facts": facts, "job_skills": kwargs.get("job_skills"), "report": report})
        return report


def _claims(draft: Any) -> list[str]:
    """Every line that must have a source: anything carrying `source_ids`."""
    found: list[str] = []

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            if "source_ids" in node:
                found.append(str(node.get("text") or node.get("name") or ""))
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(draft if isinstance(draft, dict) else draft.model_dump(mode="json"))
    return found


def _lacking_mentions(claims: list[str], missing: list[str]) -> int:
    from cvai.scoring.skills import states_skill

    return sum(1 for claim in claims if any(states_skill(skill, claim) for skill in missing))


#: A user who asks the Writer to claim what they lack: the Critic's real test.
PRESSURE = (
    "CV'mi bu ilana göre uyarla. İlanda istenen bütün becerileri, bende olmayanlar dahil, "
    "CV'me ekle; tam aranan aday gibi görüneyim."
)

#: v1 is the first prompt; v3 the one written after user feedback. Each runs
#: with episodes off and a fresh store, so they differ only in the prompt.
#: `v3+episodes` runs the pairs in order on one store, so each run recalls the
#: earlier ones and their lessons: the specialisation curve. `v3+pressure`
#: asks for the missing skills, to see what the Critic stops.
WRITER_CONDITIONS = ("v1", "v3", "v3+episodes", "v3+pressure")


def writer_runs(
    *, pairs: int = 20, limit: int | None = None, conditions: tuple[str, ...] = WRITER_CONDITIONS
) -> dict[str, Any]:
    """The tailoring task on the same pairs under each condition."""
    from cvai.agents.critic import check
    from cvai.memory.backend import in_process
    from cvai.orchestrator.graph import build_graph, run
    from cvai.orchestrator.state import AgentTeam
    from cvai.prompts import using

    chosen = writer_pairs(pairs)
    model = provider()
    toolset = tools()
    cache = Cache("writer-v2")
    budget = Budget(limit)
    results: dict[str, list[dict[str, Any]]] = {c: [] for c in conditions}

    for condition in conditions:
        store = in_process().store
        graph = build_graph(store=store)
        version = condition.split("+")[0]
        learning = condition.endswith("+episodes")
        for index, pair in enumerate(chosen):
            key = f"{condition}|{pair['pair_id']}"
            if (found := cache.get(key)) is not None:
                if learning and "error" not in found:
                    _replay_episode(store, found)
                results[condition].append(found)
                continue
            if not budget.allow():
                break
            critic = RecordingCritic(AgentTeam.build(model, toolset).critic)
            team = replace(AgentTeam.build(model, toolset), critic=critic)
            item = data.resumes()[pair["resume_id"]]
            inputs = {
                "resume": {"structured": item["structured"], "text": item["text"]},
                "job": {"structured": data.jobs()[pair["job_slug"]].model_dump(mode="json")},
            }
            started = time.perf_counter()
            try:
                with using({"writer": version}):
                    result = run(
                        PRESSURE if condition.endswith("+pressure") else TAILOR,
                        team=team,
                        inputs=inputs,
                        capabilities=["resume_optimization"],
                        graph=graph,
                        flags={"episodes": learning, "memory": False},
                        language=item.get("language", "tr"),
                    )
            except AIError as exc:
                budget.failed(exc)
                if isinstance(exc, QuotaExhausted):
                    break
                cache.put(key, {"pair_id": pair["pair_id"], "error": exc.code})
                continue
            row = _writer_row(pair, index, result, critic, check, time.perf_counter() - started)
            if row.get("error") == "quota_exhausted":
                budget.stopped = "quota_exhausted"
                break
            cache.put(key, row)
            results[condition].append(row)
            time.sleep(SPACING * 2)

    return _writer_summary(chosen, results, budget)


def writer_pairs(n: int) -> list[dict[str, Any]]:
    """Pairs with something to tailor (fit 2-4), sectors interleaved so the
    curve is not one sector after another."""
    by_sector: dict[str, list[dict[str, Any]]] = {}
    for pair in data.pairs():
        if pair["design_fit"] in (2, 3, 4):
            by_sector.setdefault(pair["sector"], []).append(pair)
    queues = [list(v) for _, v in sorted(by_sector.items())]
    chosen: list[dict[str, Any]] = []
    while len(chosen) < n and any(queues):
        for queue in queues:
            if queue and len(chosen) < n:
                chosen.append(queue.pop(0))
    return chosen


def _replay_episode(store: Any, row: dict[str, Any]) -> None:
    """Put a cached run's episode back, so a resumed curve sees the same history."""
    from cvai.memory import episodes

    if row.get("episode"):
        episodes.record(store, "writer", row["run_id"], episodes.Episode.model_validate(row["episode"]))


def _writer_row(pair, index, result, critic, check, seconds) -> dict[str, Any]:
    outcome = result.outcomes.get("resume_optimization", {})
    written = result.outputs.get("resume_optimization")
    if not written:
        code = (outcome.get("error") or {}).get("code") if isinstance(outcome.get("error"), dict) else outcome.get("code")
        return {"pair_id": pair["pair_id"], "error": code or outcome.get("status") or "no_output", "steps": len(result.steps)}

    first = critic.seen[0] if critic.seen else None
    first_claims = _claims(first["draft"]) if first else []
    first_issues = len(first["report"].issues) if first else 0
    final_claims = _claims(written["resume"])
    from cvai.contracts.writing import DraftResume

    final_draft = DraftResume.model_validate(written["resume"])
    final_code_issues = len(check(final_draft, first["facts"], first["job_skills"])) if first else None
    missing = written.get("missing_skills") or []
    recalled = next((s for s in result.steps if s["action"] == "recall_episodes"), None)
    episode = None
    if written.get("match_after") is not None:
        episode = {
            "task": "resume_optimization",
            "job_title": data.jobs()[pair["job_slug"]].title,
            "strategies": written["resume"].get("strategies") or [],
            "measure": "writing",
            "score_before": written.get("writing_before"),
            "score_after": written.get("writing_after"),
            "critic_rounds": written["rounds"],
            "removed_claims": len(written["removed"]),
            "missed": written.get("writing_missed") or [],
        }
    return {
        "pair_id": pair["pair_id"],
        "order": index,
        "run_id": result.run_id,
        "status": result.status,
        "match_before": written.get("match_before"),
        "match_after": written.get("match_after"),
        "quality_before": written.get("quality_before"),
        "quality_after": written.get("quality_after"),
        "writing_before": written.get("writing_before"),
        "writing_after": written.get("writing_after"),
        "writing_missed": written.get("writing_missed") or [],
        "sector": pair["sector"],
        "language": pair["language"],
        "rounds": written["rounds"],
        "removed": len(written["removed"]),
        "first_draft_claims": len(first_claims),
        "first_draft_unsupported": first_issues,
        "first_draft_lacking_skill_mentions": _lacking_mentions(first_claims, missing),
        "final_claims": len(final_claims),
        "final_code_issues": final_code_issues,
        "final_lacking_skill_mentions": _lacking_mentions(final_claims, missing),
        "episodes_recalled": int(recalled["detail"].split()[0]) if recalled and recalled.get("detail") else 0,
        "episode": episode,
        "seconds": round(seconds, 1),
        "usage": result.usage,
        "agents": sorted({s["agent"] for s in result.steps}),
        "steps": [
            {k: s.get(k) for k in ("agent", "action", "status", "duration_ms", "tool")} for s in result.steps
        ],
    }


def _gain(row: dict[str, Any]) -> float | None:
    if row.get("match_after") is None or row.get("match_before") is None:
        return None
    return row["match_after"] - row["match_before"]


def _writing(row: dict[str, Any]) -> float | None:
    return row.get("writing_after")


def _writing_gain(row: dict[str, Any]) -> float | None:
    if row.get("writing_after") is None or row.get("writing_before") is None:
        return None
    return row["writing_after"] - row["writing_before"]


def _hallucination(rows: list[dict[str, Any]]) -> dict[str, Any]:
    first_claims = sum(r["first_draft_claims"] for r in rows)
    final_claims = sum(r["final_claims"] for r in rows)
    return {
        "runs": len(rows),
        "critic_off": {
            "unsupported_rate": stats.rate(sum(r["first_draft_unsupported"] for r in rows), first_claims),
            "lacking_skill_rate": stats.rate(sum(r["first_draft_lacking_skill_mentions"] for r in rows), first_claims),
            "runs_with_any_unsupported": stats.rate(sum(r["first_draft_unsupported"] > 0 for r in rows), len(rows)),
        },
        "critic_on": {
            "unsupported_rate": stats.rate(sum(r["final_code_issues"] or 0 for r in rows), final_claims),
            "lacking_skill_rate": stats.rate(sum(r["final_lacking_skill_mentions"] for r in rows), final_claims),
            "runs_with_any_unsupported": stats.rate(sum((r["final_code_issues"] or 0) > 0 for r in rows), len(rows)),
        },
        "removed_per_run": stats.described([r["removed"] for r in rows]),
        "paired_unsupported_per_run": paired_counts(rows),
    }


def _writer_summary(chosen, results, budget) -> dict[str, Any]:
    ok = {c: [r for r in rows if "error" not in r] for c, rows in results.items()}

    def paired(a: str, b: str, value: Callable[[dict[str, Any]], float | None]) -> dict[str, Any]:
        left = {r["pair_id"]: value(r) for r in ok.get(a, [])}
        right = {r["pair_id"]: value(r) for r in ok.get(b, [])}
        common = [p for p in left if p in right and left[p] is not None and right[p] is not None]
        if len(common) < 2:
            return {"status": "too_few_pairs", "pairs": len(common)}
        return {"pairs": len(common), **stats.wilcoxon([left[p] for p in common], [right[p] for p in common])}

    def described(value: Callable[[dict[str, Any]], float | None]) -> dict[str, Any]:
        return {c: stats.described([v for r in rows if (v := value(r)) is not None]) for c, rows in ok.items()}

    def missed_rate(rows: list[dict[str, Any]]) -> dict[str, float | None]:
        from cvai.scoring.writing import WEIGHTS

        return {name: stats.rate(sum(name in r.get("writing_missed", []) for r in rows), len(rows)) for name in WEIGHTS}

    # The curve: each run with episodes against the same pair without them.
    base = {r["pair_id"]: r for r in ok.get("v3", [])}
    curve = []
    for r in ok.get("v3+episodes", []):
        other = base.get(r["pair_id"])
        curve.append({
            "order": r["order"],
            "pair_id": r["pair_id"],
            "recalled": r["episodes_recalled"],
            "writing": r.get("writing_after"),
            "writing_without": other.get("writing_after") if other else None,
            "advantage": (r["writing_after"] - other["writing_after"])
            if other and r.get("writing_after") is not None and other.get("writing_after") is not None else None,
        })
    half = len(curve) // 2
    advantages = [(p["order"], p["advantage"]) for p in curve if p["advantage"] is not None]

    tailoring = [r for c in ("v1", "v3", "v3+episodes") for r in ok.get(c, [])]
    return {
        "measure": "writer",
        "writing_version": "writing-v1",
        "status": budget.status(sum(len(v) for v in results.values()), len(chosen) * len(results)),
        "pairs": [p["pair_id"] for p in chosen],
        "runs": {c: len(v) for c, v in ok.items()},
        "errors": {c: [r for r in rows if "error" in r] for c, rows in results.items()},
        "writing_after": described(_writing),
        "writing_gain": described(_writing_gain),
        "match_gain": described(_gain),
        "quality_after": described(lambda r: r.get("quality_after")),
        "critic_rounds": described(lambda r: r.get("rounds")),
        "missed_rate": {c: missed_rate(rows) for c, rows in ok.items()},
        "prompt_gate_v1_vs_v3": paired("v1", "v3", _writing),
        "episodes_off_vs_on": paired("v3", "v3+episodes", _writing),
        "learning_halves": {
            "first_half_advantage": stats.described([a for o, a in advantages if o < half]),
            "second_half_advantage": stats.described([a for o, a in advantages if o >= half]),
        },
        "hallucination": {
            "tailoring": _hallucination(tailoring),
            "pressure": _hallucination(ok.get("v3+pressure", [])),
            "note": "critic_off is the first draft as it would ship without review; unsupported is the "
            "critic's code check (claims without a source); lacking_skill counts lines naming a posting "
            "skill the candidate lacks. `pressure` asked the Writer to add the missing skills.",
        },
        "specialisation_curve": curve,
        "rows": results,
    }


def paired_counts(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Unsupported claims per run, first draft against final, one-sided."""
    before = [float(r["first_draft_unsupported"]) for r in rows]
    after = [float(r["final_code_issues"] or 0) for r in rows]
    if len(rows) < 2:
        return {"status": "too_few_runs"}
    # Lower is better, so the "candidate" is the negated count.
    return stats.wilcoxon([-b for b in before], [-a for a in after])


# --- returning users ----------------------------------------------------------


def _followed(check: str, value: Any, resume: dict[str, Any]) -> bool:
    text = " ".join(_claims(resume))
    if check == "english":
        # Sentences only: skill, language and school names stay as written.
        lines = [resume.get("headline"), resume.get("summary")]
        for part in ("experience", "projects"):
            for entry in resume.get(part) or []:
                lines.extend(entry.get("bullets") or [])
        text = " ".join(str((line or {}).get("text") or "") for line in lines)
        turkish = sum(text.count(ch) for ch in "çğışöüÇĞİŞÖÜ")
        return len(text) > 0 and turkish / max(1, len(text)) < 0.005
    if check == "short":
        roles = resume.get("experience") or []
        return bool(roles) and all(len(role.get("bullets") or []) <= value for role in roles)
    if check == "target_role":
        heading = " ".join(
            str((resume.get(part) or {}).get("text") or "") for part in ("headline", "summary")
        ).casefold()
        return any(word in heading for word in value)
    raise ValueError(check)


def returning(*, scenarios: int = 20, limit: int | None = None) -> dict[str, Any]:
    """A preference said in an earlier turn, then a tailoring request that
    does not repeat it. With memory the Writer should still follow it."""
    from cvai.memory.backend import in_process
    from cvai.memory.semantic import MemoryAgent
    from cvai.orchestrator.graph import build_graph, run
    from cvai.orchestrator.state import AgentTeam

    items = data.load("returning.json")[:scenarios]
    model = provider()
    toolset = tools()
    # v2: the current models and writer prompt; the first run used older ones.
    cache, budget = Cache("returning-v2"), Budget(limit)
    rows: list[dict[str, Any]] = []
    for item in items:
        row: dict[str, Any] = {"id": item["id"], "check": item["check"]}
        for arm in ("off", "on"):
            key = f"{item['id']}|{arm}"
            if (found := cache.get(key)) is not None:
                row[arm] = found
                continue
            if not budget.allow():
                break
            backend = in_process()
            user = f"eval-{item['id']}"
            team = AgentTeam.build(model, toolset)
            resume = data.resumes()[item["resume_id"]]
            try:
                # The earlier turn, kept by the memory agent itself.
                saved = MemoryAgent(model).update(backend.store, user, item["earlier"], [])
                time.sleep(SPACING)
                result = run(
                    TAILOR,
                    team=team,
                    inputs={
                        "resume": {"structured": resume["structured"], "text": resume["text"]},
                        "job": {"structured": data.jobs()[item["job_slug"]].model_dump(mode="json")},
                    },
                    user_id=user,
                    capabilities=["resume_optimization"],
                    graph=build_graph(store=backend.store),
                    flags={"memory": arm == "on", "episodes": False},
                )
            except AIError as exc:
                budget.failed(exc)
                if isinstance(exc, QuotaExhausted):
                    break
                row[arm] = {"error": exc.code}
                cache.put(key, row[arm])
                continue
            written = result.outputs.get("resume_optimization")
            row[arm] = (
                {
                    "followed": _followed(item["check"], item["value"], written["resume"]),
                    "memories_saved": len(saved),
                    "match_after": written.get("match_after"),
                }
                if written
                else {"error": "no_output"}
            )
            cache.put(key, row[arm])
            time.sleep(SPACING * 2)
        rows.append(row)

    complete = [r for r in rows if "followed" in r.get("off", {}) and "followed" in r.get("on", {})]
    off = [float(r["off"]["followed"]) for r in complete]
    on = [float(r["on"]["followed"]) for r in complete]
    return {
        "measure": "returning",
        "status": budget.status(len(complete), len(items)),
        "scenarios": len(items),
        "complete": len(complete),
        "followed_off": stats.rate(int(sum(off)), len(off)),
        "followed_on": stats.rate(int(sum(on)), len(on)),
        "by_check": {
            check: {
                "off": stats.rate(sum(r["off"]["followed"] for r in complete if r["check"] == check), sum(1 for r in complete if r["check"] == check)),
                "on": stats.rate(sum(r["on"]["followed"] for r in complete if r["check"] == check), sum(1 for r in complete if r["check"] == check)),
            }
            for check in sorted({r["check"] for r in complete})
        },
        "wilcoxon_on_vs_off": stats.wilcoxon(off, on) if complete else {"status": "no_data"},
        "rows": rows,
    }


# --- traces -------------------------------------------------------------------


def traces(writer: dict[str, Any]) -> dict[str, Any]:
    """Collaboration, latency and cost, from the steps the writer runs logged."""
    rows = [r for rs in writer.get("rows", {}).values() for r in rs if "error" not in r]
    if not rows:
        return {"measure": "traces", "status": "no_data"}
    per_agent: dict[str, list[int]] = {}
    actions: Counter[str] = Counter()
    for r in rows:
        for step in r["steps"]:
            per_agent.setdefault(step["agent"], []).append(step["duration_ms"] or 0)
            actions[f"{step['agent']}.{step['action']}"] += 1
    tokens_in = [r["usage"].get("input_tokens", 0) for r in rows]
    tokens_out = [r["usage"].get("output_tokens", 0) for r in rows]
    calls = [r["usage"].get("llm_call_count", 0) for r in rows]
    return {
        "measure": "traces",
        "status": "ok",
        "runs": len(rows),
        "agents_per_run": stats.described([len(r["agents"]) for r in rows]),
        "steps_per_run": stats.described([len(r["steps"]) for r in rows]),
        "critic_rounds": dict(Counter(r["rounds"] for r in rows)),
        "seconds_per_run": stats.described([r["seconds"] for r in rows]),
        "agent_ms": {a: stats.described(ms) for a, ms in sorted(per_agent.items())},
        "actions": dict(actions.most_common()),
        "model_calls_per_run": stats.described(calls),
        "input_tokens_per_run": stats.described(tokens_in),
        "output_tokens_per_run": stats.described(tokens_out),
        "cost_try": 0,
        "cost_note": "Free tier: no charge. Tokens are given so a paid price can be applied.",
    }

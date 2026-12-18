# HireBit

Türkçe ve İngilizce, oyun hissi veren, ücretsiz bir CV hazırlama ve ATS simülasyonu. Arka planda
LangGraph üzerinde çok ajanlı bir yapay zekâ sistemi çalışır. SENG360 Agentic AI dersi, Part 2 projesi.

> **Değerlendirme için:** ödevin her şartının kodda nerede karşılandığı ve kanıtı
> [docs/RUBRIC_MAP.md](docs/RUBRIC_MAP.md) dosyasındadır.

## Mimari (özet)

```mermaid
graph LR
  U[Kullanıcı: web/] -->|/api| W[Next.js route handlers]
  W -->|Bearer token| R[POST /v1/run]
  R --> O[Orchestrator<br/>router + plan]
  O --> S1[Resume] & S2[Job] & S3[Matching] & S4[Advisor] & S5[Interview] & S6[Knowledge]
  O --> WC[Writer ⇄ Critic<br/>alt graf, ≤2 tur]
  S1 & S2 & S3 & S6 & WC -->|MCP stdio| T[MCP sunucusu<br/>6 araç]
  T --> E[(ESCO API)] & DB[(Supabase)] & V[(Chroma + BM25)]
  O & WC --> G[Gemini ücretsiz katman]
  O --> M[(Hafıza: PostgresSaver,<br/>PostgresStore + pgvector)]
  P[panel/] -->|izler| R
```

| Bileşen | Teknoloji |
|---|---|
| Çok ajanlı çatı | LangGraph `StateGraph`: yönetici (Orchestrator) + 8 uzman ajan + Critic + Memory |
| LLM | Gemini (`gemini-3.5-flash-lite`, yedek `gemini-3.1-flash-lite`), ücretsiz katman |
| RAG | 45 kariyer rehberi; Chroma (Gemini embedding) + BM25, RRF ile birleştirme; arama gerekli mi kararı ve sorgu yenileme |
| MCP | Kendi sunucumuz (`mcp` 2.x `MCPServer`), 6 araç; ajanlar araçlara yalnızca MCP ile ulaşır |
| API | ESCO beceri API'si, Supabase, kendi FastAPI uçlarımız |
| Hafıza | Kısa süreli, kalıcı (checkpointer), semantik (pgvector), epizodik, prosedürel (sürümlü prompt) |
| Öğrenme | Epizodik hafızadan dersler, Wilcoxon kapılı prompt sürümleri, yönlendirici düzeltmeleri |

## Klasörler

| Klasör | İçerik |
|---|---|
| `ai-service/` | Python backend: orchestrator, uzman ajanlar, RAG, API, değerlendirme |
| `web/` | Ana site (Next.js + Supabase) |
| `panel/` | Ajan izleme ve ölçüm paneli (Next.js) |
| `docs/` | Rubrik eşlemesi, proje planı, lab eşlemesi, grafikler, ekran görüntüleri ([içindekiler](docs/README.md)) |
| `design/refs/` | Referans görseller |

Sistemin tamamı ve fazlar: [docs/PROJE_PLANI.md](docs/PROJE_PLANI.md).
Ajanların çalışma sırası: [docs/graph.md](docs/graph.md).
AI kullanımı kaydı: [AI_USAGE.md](AI_USAGE.md).

## Çalıştırma

Gerekenler: Python 3.11+, [uv](https://docs.astral.sh/uv/), Node.js 24+.

Önce şablonları kopyalayıp doldurun. Gerçek değerler git'e girmez.

| Şablon | Kopyası |
|---|---|
| `ai-service/.env.example` | `ai-service/.env` |
| `web/.env.example` | `web/.env.local` |
| `panel/.env.example` | `panel/.env.local` (isteğe bağlı; yoksa demo modu) |

```bash
# 1) Backend: http://localhost:8000
cd ai-service
uv sync --no-editable
uv run --no-editable uvicorn --app-dir src cvai.api.main:app --port 8000

# 2) Site: http://localhost:3000
cd web && npm install && npm run dev

# 3) Panel: http://localhost:3001
cd panel && npm install && npm run dev -- --port 3001
```

Panelin canlı modu için `panel/.env.local`: `DEMO_MODE=false`,
`AGENT_API_URL=http://localhost:8000/rag`.

## Testler

```bash
cd ai-service && uv run --no-editable pytest                    # backend
cd ai-service && uv run --no-editable pytest eval/promptevals   # değerlendirme aracı
cd web && npm test
cd panel && npm test
```

Ajan ekibini gerçek modelle bir kez denemek için (Gemini kotası harcar, uydurma kişi verisi kullanır):
`cd ai-service && uv run --no-editable python scripts/run_smoke.py match` ya da `tailor`.

Yukarıdaki testler ücretsizdir ve AI çağrısı yapmaz. `web` içindeki `npm run test:db`
gerçek bir Supabase veritabanı ister, bu yüzden CI'da çalışmaz.

## Yayınlama (ücretsiz)

| Parça | Yer | Kök klasör | Not |
|---|---|---|---|
| AI servisi | Render (free, Docker) | `ai-service/` | `render.yaml` hazır. Bilgi tabanı imajın içinde. |
| Site | Vercel | `web/` | Ortam değişkenleri `web/.env.example`'da. |
| Panel | Vercel | `panel/` | `DEMO_MODE` boş bırakılırsa salt okunur demo. |

**Kullanım sınırı:** localde kapalı. Yayında Render'da
`CVAI_VISITOR_REQUESTS_PER_DAY=15` ve `CVAI_TOTAL_REQUESTS_PER_DAY=250` (0 = kapalı).
Vercel'de `AI_SERVICE_TIMEOUT_MS=55000` önerilir (fonksiyon sınırı 60 sn).

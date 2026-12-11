# CV.AI

Türkçe, oyun hissi veren, ücretsiz bir CV hazırlama ve ATS simülasyonu. Arka planda
çok ajanlı bir yapay zekâ sistemi çalışır. SENG360 Agentic AI dersi, Part 2 projesi.

## Klasörler

| Klasör | İçerik |
|---|---|
| `ai-service/` | Python backend: orchestrator, uzman ajanlar, RAG, API, değerlendirme |
| `web/` | Ana site (Next.js + Supabase) |
| `panel/` | Ajan izleme ve ölçüm paneli (Next.js) |
| `docs/` | Proje planı, ödev dosyaları, eski tasarım notları (`history/`) |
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

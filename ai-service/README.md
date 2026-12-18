# ai-service: HireBit backend

Python 3.11, FastAPI, LangGraph. Çok ajanlı sistemin tamamı `src/cvai/` altındadır.
Kurulum ve çalıştırma için kökteki [README](../README.md); çalışma grafı için
[docs/graph.md](../docs/graph.md).

## Paketler

| Paket | İçerik |
|---|---|
| `orchestrator/` | Yönetici ajan. `router.py` isteği yeteneklere ayırır, `graph.py` LangGraph `StateGraph`'ı kurar (plan → aşama aşama paralel çalıştırma → topla), `specialists.py` her uzmanı bir düğüm olarak sarar; Writer ⇄ Critic ayrı alt graftır |
| `agents/` | Uzman ajanlar: Resume, Job, Matching, Writer, Critic, Interview, Advisor (Career), Knowledge |
| `contracts/` | Ajanlar arası bütün veri: Pydantic şemaları ("interfaces, not vibes") |
| `prompts/<ajan>/vN.md` | Sürümlü istemler; etkin sürüm `prompt_versions` tablosundan gelir |
| `memory/` | Kısa süreli (konuşma + özet), kalıcı (`PostgresSaver`), uzun süreli semantik (`PostgresStore` + pgvector), epizodik (`episodes.py`) |
| `learning/` | Öğrenme: prompt kapısı (`gate.py`, tek yönlü Wilcoxon), sürüm kaydı, yönlendirici düzeltmeleri (`routing.py`) |
| `scoring/` | AI'sız puanlar: ATS kalitesi (`ats.py`), ilan eşleşmesi (`match.py`), Writer'ın yazım kalitesi (`writing.py`) |
| `mcp_server/`, `mcp_client.py` | Kendi MCP sunucumuz (6 araç) ve ajanların stdio istemcisi |
| `knowledge/` | RAG: Chroma + BM25 + RRF, arama gerekli mi kararı, sorgu yenileme ([ayrıntı](src/cvai/knowledge/README.md)) |
| `provider/` | Gemini istemcisi: anahtar havuzu, kota/yeniden deneme, model yedeği, düşünme payı; `breaker.py`: sürekli hata veren modeli duraklatır, ağ yokken hızlı hata verir |
| `monitoring/` | Gözlemlenebilirlik: JSON log (`logs/service.jsonl`), canlı bağımlılık kontrolleri, **log analiz ajanı** (`analyzer.py`), kendini onarma (`remediation.py`) |
| `resume/` | PDF/DOCX okuma (`pypdf`, `python-docx`); metin katmanı olmayan PDF ve görseller modelle okunur |
| `evaluation/` | Ölçümler ve istatistik (bkz. aşağıda) |
| `api/` | HTTP uçları |
| `esco.py`, `jobs.py` | ESCO beceri API'si ve simülasyon ilanları (Supabase) |

## Ajanlar

| Ajan | Yetenek | Ne yapar |
|---|---|---|
| Orchestrator | — | İsteği yeteneklere ayırır, bağımlılığa göre aşamalı plan çıkarır, uzmanları başlatır |
| Resume | `resume_analysis` | CV'yi okur, yapılandırır, ATS kalitesini kodla puanlar |
| Job | `job_analysis`, `job_search`, `company_analysis` | İlanı (metin, dosya, ekran görüntüsü) yapılandırır, ilan arar |
| Matching | `skill_matching` | CV–ilan eşleşmesi: kod + ESCO + embedding, kişisel alan almaz |
| Writer | `resume_optimization`, `resume_creation` | Yalnızca kullanıcının verdiği bilgiyle, kaynak göstererek CV yazar |
| Critic | — | Writer'ı denetler: önce kod, sonra LLM; kaynaksız iddia CV'den çıkar (en fazla 2 tur) |
| Interview | `competency_interview` | İlk CV için soru ve senaryolar; yetkinlikler kullanıcı onayından geçer |
| Advisor (Career) | `career_recommendation`, `application_analysis` | Başvuru yorumu, düşük puanda uyarı |
| Knowledge | `rag_search`, `document_search` | Kariyer rehberlerinde kaynaklı cevap |
| Memory | — | Hafızayı yükler, yazar, Writer epizotlarını kaydeder |

## Uçlar

Hepsi `Authorization: Bearer CVAI_SERVICE_TOKEN` ister (sağlık kontrolü hariç).

| Uç | İş |
|---|---|
| `POST /v1/run` | İsteği planlar, gereken ajanları çalıştırır, her birinin sonucunu ve izini döner |
| `POST /v1/route` | Yalnızca plan |
| `GET /v1/capabilities` | Yetenek listesi |
| `POST /v1/resume/extract`, `/v1/resume/analyze` | Yalnızca CV okuma / analiz |
| `GET /v1/memories`, `DELETE /v1/memories[/{id}]`, `DELETE /v1/threads/{id}` | Hafızayı görme ve silme hakkı |
| `POST /v1/feedback` | Kullanıcının oyu; ilgili epizodun önemini değiştirir |
| `GET /v1/health` | Sağlık |
| `GET /v1/ops/report?hours=24&explain=false` | Log analiz ajanının raporu: istatistik, bulgular, alınan önlemler ve etkileri |
| `GET /v1/ops/events`, `GET /v1/ops/checks` | Son uyarı/hata olayları; internet, Gemini ve veritabanı kontrolü |
| `POST /v1/ops/actions/{id}/resolve` | İyileştirme kaydını kapatır |
| `/rag/...` | Bilgi ajanının bağımsız uçları (`panel/` kullanır) |

## MCP araçları

Ajanlar araçlarına yalnızca MCP üzerinden ulaşır. Sunucu ilk araç çağrısında ayrı süreç olarak
başlar ve stdio ile konuşur.

| Araç | İş | Arkasında |
|---|---|---|
| `rag_search` | Kariyer rehberlerinde arama | Chroma + BM25 + RRF, `corpus/` (45 rehber) |
| `parse_resume`, `parse_job` | Dosyayı (PDF, DOCX, TXT, MD) metne çevirir | `pypdf`, `python-docx` |
| `score_match` | Eşleşme puanı, kişisel bilgi alanı kabul etmez | Kod + ESCO + Gemini embedding |
| `esco_lookup` | Beceri adını AB taksonomisinde bulur | ESCO API (anahtarsız) |
| `list_jobs` | Kurgusal şirketlerin simülasyon ilanları | Supabase, yoksa `data/demo_jobs.json` |

Aynı sunucu Claude Desktop'a da bağlanır (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "hirebit": {
      "command": "C:/path/to/HireBit/ai-service/.venv/Scripts/python.exe",
      "args": ["-m", "cvai.mcp_server", "--project-dir", "C:/path/to/HireBit/ai-service"],
      "env": { "PYTHONPATH": "C:/path/to/HireBit/ai-service/src" }
    }
  }
}
```

ESCO Türkçe desteklemediği için Türkçe beceri adları önce eşanlamlı listesiyle İngilizceye
çevrilir. ESCO'ya yalnızca beceri adları gider.

İlk kurulum: `uv run --no-editable python scripts/build_corpus.py` (rehberleri dizine ekler),
`uv run --no-editable python scripts/seed_jobs.py` (ilanları Supabase'e yazar).

Sunucuyu başlatmak: `uv run --no-editable uvicorn cvai.api.main:app --port 8000`. Kurulum
editable olmadığı için sunucu `src/`'yi değil `.venv`'e kopyalanmış paketi çalıştırır: kod
değiştiyse önce `uv sync --no-editable --reinstall-package cvai-ai-service`.

## Ölçümler

Veri setleri `eval/datasets/`, sonuçlar `eval/results/*.json`, grafikler `docs/figures/`.
Her ölçüm modelin cevabını `eval/cache/` altında saklar; yarıda kalan ölçüm kaldığı yerden sürer.

```bash
uv run --no-editable python scripts/evaluate.py validity    # ATS puanı ↔ insan puanı (Spearman, ICC), genelleme
uv run --no-editable python scripts/evaluate.py fairness    # isim/cinsiyet/yaş değişince puan değişiyor mu
uv run --no-editable python scripts/evaluate.py retrieval   # RAG: recall@k, MRR (anahtar kelime / vektör / hibrit)
uv run --no-editable python scripts/evaluate.py router      # yönlendirici doğruluğu, 5 tekrar
uv run --no-editable python scripts/evaluate.py citations   # cevapta kaynak gösterme
uv run --no-editable python scripts/evaluate.py memory      # hafıza kesinlik/duyarlılık, silme
uv run --no-editable python scripts/evaluate.py writer      # prompt v1↔v3, epizodik hafıza, Critic (baskılı istek dahil)
uv run --no-editable python scripts/evaluate.py returning   # tekrar gelen kullanıcı, hafıza açık/kapalı
uv run --no-editable python scripts/evaluate.py models      # iki ücretsiz modelin karşılaştırması
uv run --no-editable python scripts/evaluate.py traces      # iş birliği izi, gecikme, token
uv run --no-editable python scripts/evaluate.py ops         # log analiz ajanı: hata enjeksiyonu, kendini onarma
uv run --no-editable python scripts/evaluate.py figures     # bütün grafikler
```

`validity`, `fairness` ve `ops` model çağırmaz. Diğerleri Gemini'nin ücretsiz katmanını kullanır ve kota
dolunca durumu `status` alanına yazarak durur.

## Gözlemlenebilirlik ve kendini onarma

Döngü: **hata → log → analiz → önlem → yeniden ölçüm**.

| Parça | Ne yapar |
|---|---|
| Log | Her istek tek satır (`route`, `status`, `duration_ms`, `request_id`); yavaş istek ve 5xx uyarı olur. `logs/service.jsonl` (JSON satırları, 2 MB'da döner). E-posta, telefon ve anahtarlar maskelenir |
| Kayıt | Her çalıştırma `ai_runs`, `agent_steps` ve `run_quality` tablolarına yazılır (yalnızca sayı ve etiket); veritabanı yoksa bellekte tutulur |
| Kontroller | İnternet (Gemini sunucusuna TCP), Gemini anahtar havuzu ve devre kesici, veritabanı, log dosyası |
| Log analiz ajanı | Ölçer (hata oranı, hata kodları, ajan başına p50/p95, yeniden denemeler, kalite sinyalleri), kurallarla teşhis koyar (kanıt, olası neden, ne yapılmalı), istenirse model kök neden özeti yazar; model yoksa kural özeti kalır |
| Kendini onarma | Devre kesici (3 hatada model 5 dk duraklar), hızlı hata (ağ yokken beklemeden döner), tasarruf modu (kota dolunca özet ve bellek güncellemesi 15 dk durur), prompt iyileştirme kaydı (Wilcoxon kapısına bağlı). Her önlem sonraki çalıştırmalarla ölçülür: önce/sonra hata oranı |
| Zamanlayıcı | Analiz 10 dakikada bir kendiliğinden çalışır (`CVAI_OPS_INTERVAL_SECONDS`), raporlar `ops_reports` tablosunda birikir |

```bash
uv run --no-editable python scripts/ops_report.py --explain   # gerçek kayıtlardan rapor → eval/results/ops_report.json
```

Panel: `/operations` (Sistem sağlığı).

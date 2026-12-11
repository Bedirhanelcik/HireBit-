# Ders konuları ve projedeki karşılıkları

SENG360 Week 9–12 sunumları ve 20 lab notebook'undan çıkarıldı (2026-12-11). Yalnızca
başlıklar ve ana konular esas alındı; ders kodu kopyalanmadı. Kaynak dosyalar hocaya ait
olduğu için `docs/course-labs/` altında, git dışında durur.

Durum: ✅ çalışıyor · ⏳ sonraki faz

## Ajan tasarımı

| Ders konusu | Kaynak | Projede | Durum |
|---|---|---|---|
| Manager-Worker | W12, sayfa 20–24 | Orchestrator yönetir, uzman ajanlar çalışır | ✅ |
| Plan-and-Execute: hata olunca körlemesine tekrar etmez, planı uyarlar | W12, 19 | Executor bir kez yeniden dener, sonra yalnızca bağımlı adımları atlar | ✅ |
| Sıralı ve paralel iş birliği | W12, 46 | Bağımlı yetenekler sırayla, bağımsızlar aynı aşamada paralel | ✅ |
| Reflection | W12, 44 | Writer yazar, Critic denetler, en fazla 2 tur | ✅ |
| Guardrails: kod denetimi + LLM-as-a-Judge + insan onayı | W12, 43 | Critic önce kodla, sonra LLM ile bakar; yetkinlikleri kullanıcı onaylar | ✅ |
| "Define Interfaces, Not Vibes" | W12, 47 | Ajanlar arası bütün veri Pydantic şemalı | ✅ |
| Tam iz kaydı, token ve deneme sayısı | W12, 47 ve 52 | `RunRecorder`, `UsageLedger` | ✅ |
| Bileşen ve uçtan uca değerlendirme | W12, 41 | Ajan testleri + `/v1/run` senaryoları; Faz 4 ölçümleri `ai-service/scripts/evaluate.py` (yönlendirici, arama, bellek, critic, prompt kapısı, adillik; bootstrap GA + Wilcoxon), sonuçlar `eval/results/`, şekiller `docs/figures/` | ✅ (insan etiketleri bekleniyor) |

## LangGraph (Week 10)

| Lab | Projede | Durum |
|---|---|---|
| My First Graph, Multiple Inputs | `RunState`: kullanıcı, CV, ilan, soru | ✅ |
| Sequential Agent | Aşamalı plan: ilan ve CV → eşleştirme → tavsiye | ✅ |
| Conditional Agent, Multiple Edges | `dispatch` düğümünün plana göre yönlendirmesi | ✅ |
| Looping | Writer ⇄ Critic | ✅ |
| Multi-Agent (2 ajan) | Writer + Critic alt grafı. Lab'daki devir (handoff) yerine merkezî yönetim seçildi: izlemesi ve test etmesi daha kolay | ✅ |

## RAG (Week 11)

| Konu | Projede | Durum |
|---|---|---|
| Agentic RAG: arama gerekli mi kararı | `ResearchAgent.needs_retrieval` | ✅ |
| Belge yeterli mi, değilse sorguyu yeniden yaz (en fazla 2) | `assess_passages` → yeni sorgu, `max_searches=2` | ✅ |
| Embedding ve vektör veritabanı | Gemini embedding + Chroma, ek olarak BM25 ve RRF | ✅ |
| Prompt tasarımı: görev, bağlam, kısıt, çıktı biçimi | `prompts/<ajan>/v1.md` | ✅ |

## MCP (Week 9)

| Konu | Projede | Durum |
|---|---|---|
| Kendi MCP sunucunu yaz, stdio istemcisi | `cvai/mcp_server/` (6 araç), `cvai/mcp_client.py`; ajanlar araçlara yalnızca MCP üzerinden ulaşır | ✅ |
| Araç ile ajan ayrımı | Araç getirir, okur, hesaplar; akıl yürütme ajanda kalır. Aynı sunucu Claude Desktop'a da bağlanır | ✅ |
| Araç içinden dış API çağırma | `esco_lookup` ve `score_match` ESCO'ya, `list_jobs` Supabase'e gider | ✅ |

`mcp` 2.x'te sunucu sınıfının adı `MCPServer`. Sunumdaki `mcp.server.fastmcp` yolu 1.x'e ait;
`fastmcp` ise ayrı bir pakettir.

## Hafıza (Week 12)

| Lab | Projede | Durum |
|---|---|---|
| Persistent Memory | `thread_id` + `PostgresSaver` (`agent_memory` şeması); yeniden başlatmada konuşma sürer (canlı test) | ✅ |
| Short-term memory and context management | `messages` + `trim_messages`; 1500 token aşılınca eskiler `summarize` düğümünde özetlenir | ✅ |
| Long-term memory, PostgreSQL EX1/EX2 | `PostgresStore` + pgvector; `upsert_memory` / `delete_memory` araçları, çelişen bilgi güncellenir | ✅ |
| Long-term semantic memory | `("memories", user_id)`; isteğe göre anlamsal arama, hassas veri kodla reddedilir | ✅ |
| Episodic memory and learning from past runs | `("episodes", "writer")`: strateji etiketi + önce/sonra puan + kullanıcı oyu; 0,4 benzerlik + 0,3 önem + 0,3 yenilik | ✅ |
| All Memory Types | Beşi tek grafta: `memory_load` → … → `memory_write` → `reflection` → `summarize` | ✅ |

Prosedürel hafıza lab'larda yok, projenin kendi eklemesidir: `prompts/<ajan>/vN.md` + `prompt_versions` tablosu; yeni sürüm tek yönlü Wilcoxon (p < 0,05) geçmeden etkinleşmez (`cvai/learning/gate.py`). Router, değerlendirmede yanlış yönlendirdiği örneklerden düzeltme alır (`learning/routing.py`).

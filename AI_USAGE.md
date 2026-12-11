# AI Kullanım Kaydı

Dersin kuralı: AI kullanımı belirtilmeli, gerekçelendirilmeli ve grup tarafından açıklanabilmeli.
Faz 0'dan önceki kod için kayıt tutulmadı; AI kullanıldıysa grup buraya eklemeli.

| Tarih | Araç | Ne yapıldı | Dosyalar | Neden |
|---|---|---|---|---|
| 2026-12-11 | Claude Code | Ayrı projeler tek düzende birleştirildi, eski adlar CV.AI oldu | `ai-service/`, `web/`, `panel/`, `docs/` | Tek ürün, plan bölüm 1 |
| 2026-12-11 | Claude Code | Tavsiye adımı eşleştirmeden sonraya alındı, dolaylı bağımlılıklar da sayılıyor; 3 test | `ai-service/src/cvai/capabilities.py`, `ai-service/tests/test_cvai_routing.py` | Master agent tavsiyeyi eşleştirme sonucu çıkmadan planlıyordu |
| 2026-12-11 | Claude Code | promptevals testleri kaynaktan okuyor, tek sanal ortam | `ai-service/pyproject.toml`, `ai-service/eval/promptevals/pyproject.toml` | Eski ortam taşınan klasörü gösteriyordu |
| 2026-12-11 | Claude Code | Tüm testleri çalıştıran tek CI | `.github/workflows/ci.yml` | Eski workflow alt klasördeydi, GitHub çalıştırmıyordu |
| 2026-12-11 | Claude Code | README, proje kuralları ve env şablonları | `README.md`, `CLAUDE.md`, `*/.env.example` | Kurulumun ve kuralların tek yerden okunması |
| 2026-12-11 | Claude Code | Ajanların veri şemaları, prompt'ların dosyalara taşınması, ilk CV yetenekleri | `ai-service/src/cvai/contracts/`, `prompts/`, `capabilities.py` | Ajanlar arası veri şemalı, prompt'lar sürümlü olsun |
| 2026-12-11 | Claude Code | CV ile ilanı karşılaştıran eşleşme puanı; AI kullanmaz, kişisel bilgi alanı yoktur | `ai-service/src/cvai/scoring/match.py`, `skills.py` | Aynı girdi hep aynı puanı versin, puan açıklanabilsin |
| 2026-12-11 | Claude Code | Job, Matching, Writer, Critic, Advisor, Interview ve Knowledge ajanları | `ai-service/src/cvai/agents/` | Plan bölüm 4; Critic kaynaksız iddiayı önce kodla yakalar |
| 2026-12-11 | Claude Code | LangGraph executor, anonim çalışma kaydı ve `POST /v1/run` | `ai-service/src/cvai/orchestrator/`, `api/run_routes.py` | Router planı çıkarıyordu, çalıştıran kod yoktu |
| 2026-12-11 | Claude Code | CV kalite puanı Türkçe ölçülebilir sonuçları da tanıyor (ör. %43); 11 test | `ai-service/src/cvai/scoring/ats.py` | Canlı denemede Türkçe CV haksız puan kaybediyordu |
| 2026-12-11 | Claude Code | MCP sunucusu (6 araç) ve ajanların MCP istemcisi; ESCO istemcisi | `ai-service/src/cvai/mcp_server/`, `mcp_client.py`, `esco.py` | Rubrikteki MCP ve API entegrasyonu; ajanlar araçlara MCP ile ulaşır |
| 2026-12-11 | Claude Code | 30 kurgusal ilan, 14 kurgusal şirket ve yükleme betiği | `ai-service/data/demo_jobs.json`, `scripts/seed_jobs.py` | ATS simülasyonu için ilan verisi; gerçek şirket taklit edilmez |
| 2026-12-11 | Claude Code | 44 Türkçe kariyer rehberinin ilk taslakları (grup okuyup onaylamalı) | `ai-service/corpus/` | RAG korpusu; kaynak listesi `corpus/SOURCES.md` |
| 2026-12-11 | Claude Code | Simülasyon şeması: profil onayı, ilan yapısı, tekrarlanabilir başvuru, geri bildirim, prompt sürümleri | `web/supabase/migrations/0012_simulation.sql`, `web/tests/db/` | Plan 4.4; profiller herkese açıktı, kapatıldı |
| 2026-12-11 | Claude Code | Beş hafıza türü: konuşma + özet, kalıcı checkpoint, semantik kullanıcı hafızası, anonim Writer epizotları, prompt sürümleri; hafıza uçları | `ai-service/src/cvai/memory/`, `learning/`, `api/memory_routes.py`, `web/supabase/migrations/0013_agent_memory.sql` | Rubrikteki öğrenme şartı; kullanıcı hatırlananları görüp silebilir |
| 2026-12-11 | Claude Code | Pixel tasarım sistemi (buton, panel, maskot, ses sprite'ı, sahne geçişi), landing ve scroll sahneleri, anonim oturum | `web/components/pixel/`, `web/components/landing/`, `web/components/motion/`, `web/scripts/make-sounds.mjs` | Faz 5; sesler kodla sentezlendi, dış lisans yok |
| 2026-12-11 | Claude Code | ATS simülasyonu: durum makinesi, kural tabanlı chatbot, sürükle-bırak, ilan listesi, sonuç ekranı, API uçları, Playwright testleri | `web/components/ats/`, `web/lib/ats/`, `web/app/api/ats/`, `web/tests/e2e/` | Faz 6; chatbot mesajları AI çağırmaz |
| 2026-12-11 | Claude Code | CV oluşturma: ilana göre CV (ilan/CV kilitleme, öneri butonu), AI'ya anlat (sohbet, sesli giriş, canlı önizleme), ilk CV (sorular, pixel senaryo sahneleri, yetkinlik onayı); kaydetme ve PDF | `web/components/cv/`, `web/lib/cv/`, `web/app/cv-olustur/`, `web/app/api/cv/`, `web/supabase/migrations/0014_resume_source.sql` | Faz 7; iletişim bilgisi Writer'a gitmez, onaylanmayan yetkinlik CV'ye girmez |
| 2026-12-11 | Claude Code | Eşleşme puanı match-v2: aşırı nitelik cezası (ilan kıdem bandı), anahtar kelimede kök karşılaştırma; ilanlara kıdem alanı | `ai-service/src/cvai/scoring/match.py`, `contracts/job.py`, `jobs.py`, `tests/test_cvai_match_calibration.py` | Faz 4; 3 yıllık aday staj ilanında artık en üstte değil |
| 2026-12-11 | Claude Code | Ölçüm altyapısı: kurgusal CV ve veri setleri, istatistik yardımcıları (bootstrap GA, Spearman, κ, ICC, Wilcoxon), çevrimdışı ve önbellekli canlı ölçümler, şekiller | `ai-service/src/cvai/evaluation/`, `ai-service/scripts/evaluate.py`, `ai-service/eval/datasets/`, `ai-service/eval/results/`, `docs/figures/` | Faz 4; insan etiketleri grup tarafından doldurulacak |
| 2026-12-11 | Claude Code | Panel ölçüm kartları: sonuç dosyalarını okuyan özet | `panel/lib/measurements.ts`, `panel/components/measurements.tsx`, `panel/app/evaluation/page.tsx` | Faz 4; dosya yoksa "henüz koşulmadı" der |
| 2026-12-11 | Claude Code | CV'lerim cilası: açılan CV kartı, önizleme, PDF, "bu CV ile başvur", başvuru sonucu penceresi; landing'de lazy voxel CV (three + R3F, mobilde ve reduced-motion'da kapalı) | `web/components/history/`, `web/components/landing/{hero-art,voxel-cv}.tsx`, `web/tests/e2e/polish.spec.ts` | Faz 8 |

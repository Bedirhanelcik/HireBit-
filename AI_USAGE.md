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

# CV.AI

`docs/PROJE_PLANI.md` projenin tek doğru kaynağıdır. Her fazdan önce oku.

## Klasörler

- `ai-service/`: Python backend. Kod `src/cvai/` altında; RAG ve araştırma ajanı `src/cvai/knowledge/`.
- `ai-service/eval/promptevals/`: değerlendirme aracı. Kendi `pyproject.toml`'u var, ayrı ortamı yok.
- `web/`: ana site. `panel/`: ajan izleme ve ölçüm paneli.
- `archive/`: emekli prototip. Git'te değildir, buradan import yapma.

Tek ürün: eski adları (RAG, LLM, Crux, IntenCareer, Agent Lab) yeni koda veya arayüze geri getirme.

## Kurallar

- Arayüz dili Türkçe. Kod, değişken ve commit mesajları İngilizce.
- **Ücretli servis yok.** Yeni bağımlılık eklemeden önce ücretsiz olduğunu doğrula.
- AI çağrısı gerekmeyen yerde AI kullanma (chatbot durum mesajları, ATS puanı).
- Writer asla kullanıcının vermediği deneyim, okul veya beceri eklemez.
- Kişisel veri log'lara yazılmaz. `agent_runs`'a sadece anonim özet girer.
- Her fazın sonunda testleri çalıştır ve kısa rapor ver: ne yapıldı, ne test edildi, ne eksik.
- AI ile üretilen her önemli kod parçasını `AI_USAGE.md`'ye bir satırla yaz.
- Tasarım işlerinde `.claude/skills/cvai-game-ui/SKILL.md` kurallarına uy.
- Rapor metnini yazma. Rapor için yalnızca malzeme hazırla: grafik, tablo, ekran görüntüsü, sayı.
- `.env` değerlerini yazdırma ve commit'leme.

## Komutlar

```bash
cd ai-service && uv sync --no-editable
cd ai-service && uv run --no-editable pytest
cd ai-service && uv run --no-editable pytest eval/promptevals
cd web && npm test        # npm run test:db gerçek Supabase ister
cd panel && npm test
```

`--no-editable` şart: proje yolunda Türkçe karakter var, editable kurulumun `.pth`
dosyası Windows'ta okunamıyor. Testler kaynağı `src/`'den okur, yeniden kurulum gerekmez.

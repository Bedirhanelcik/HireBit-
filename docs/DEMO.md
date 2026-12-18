# Demo senaryosu (5 dakika)

Hazırlık: üç sunucu açık, tarayıcı gizli pencerede (temiz anonim oturum), ses açık.

```bash
cd ai-service && uv run --no-editable uvicorn cvai.api.main:app --app-dir src --port 8000
cd web && npm run dev -- --port 3100
cd panel && npm run dev
```

Yedek: canlı ajan yavaşlarsa `docs/screenshots/` sırasıyla gösterilir.

| Süre | Ekran | Ne yapılır | Ne gösterilir (rubrik) |
|---|---|---|---|
| 0:00–0:30 | Landing `/` | Sayfa açılır, aşağı kaydırılır | Pixel tasarım, 3D voxel CV, ajan sahneleri. Giriş yok: anonim oturum |
| 0:30–1:45 | `/ats-simulasyonu` | Chatbot karşılar → `deniz-cv.docx` sürüklenir → ilanlar sıralanır → bir ilan açılır → başvur | **Resume + Job + Matching ajanları**, **MCP** (ilan ve ESCO araçları), kural tabanlı ATS puanı ve dökümü, Advisor yorumu (**LLM**) |
| 1:45–2:45 | Sonuç → "Bu ilana göre CV'mi hazırla" | İlan ve CV kilitli gelir → öneri butonu | **Writer ⇄ Critic** döngüsü, önce/sonra puan, "Critic bunları çıkardı" ve eksik beceriler: **uydurma yasağı** |
| 2:45–3:30 | `/cv-olustur/ilk-cv` | 2–3 soru geçilir, bir senaryo sahnesi seçilir, yetkinlik onay ekranı | **Interview ajanı**, "Bu psikolojik bir test değildir", onaysız yetkinlik CV'ye girmez (**etik**) |
| 3:30–4:00 | `/cvlerim` | Kaydedilen CV açılır, PDF; "Hakkımda hatırlananlar"dan bir madde silinir | **Hafıza** (semantik, kullanıcıya görünür ve silinebilir), KVKK silme hakkı |
| 4:00–4:45 | Panel `/evaluation` | Ölçüm grafikleri | 5 tekrar, ort ± std, %95 GA, Spearman, κ, Wilcoxon, recall@k/MRR, **adalet testi** |
| (+30 sn) | Panel `/operations` | Sistem sağlığı sayfası; istenirse ai-service durdurulup sayfa yenilenir | **Gözlemlenebilirlik**: bağımlılık kontrolleri, bulgular (kanıt, neden, önlem), alınan önlemler ve önce/sonra hata oranı, son log olayları |
| 4:45–5:00 | Panel `/system` + `docs/graph.md` | Mimari ve ajan grafiği | Çoklu ajan planı, paralel aşamalar, **RAG** (Knowledge ajanı) |

## Söylenecek tek cümleler

- ATS puanı AI ile değil, kodla hesaplanır; aynı CV her seferinde aynı puanı alır.
- Ad, yaş, cinsiyet ve adres puan tipinde alan olarak yoktur.
- Writer'ın her cümlesi kullanıcının verdiği bir bilgiye bağlıdır; bağlanamayan cümleyi Critic siler.
- Öğrenme: Writer'ın iyi sonuçları anonim epizot olarak saklanır; yeni prompt sürümü yalnızca Wilcoxon testini geçerse devreye girer.

## Olası sorular

| Soru | Gösterilecek yer |
|---|---|
| Hafıza nerede tutuluyor? | `ai-service/src/cvai/memory/`, Supabase `agent_memory` şeması |
| Uydurma nasıl engelleniyor? | `ai-service/src/cvai/agents/critic.py`, `web/components/cv/written-report.tsx` |
| Hata olunca nerede görüyoruz? | `ai-service/logs/service.jsonl`, `ai_runs`/`agent_steps`, panel `/operations`, `GET /v1/ops/events` |
| İnternet yoksa? | Devre kesici hızlı hata moduna geçer: 40 çağrıda bekleme 101 sn → 4 sn (`eval/results/ops.json`) |
| Testler? | CI: backend, ölçüm aracı, web birim, web e2e (Playwright, masaüstü + mobil), panel |

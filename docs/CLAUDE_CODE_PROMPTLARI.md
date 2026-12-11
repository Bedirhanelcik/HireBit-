# Claude Code Promptları (sırayla)

Hazırlık:
1. `PROJE_PLANI.md` dosyasını repoya `docs/PROJE_PLANI.md` olarak koy.
2. `SKILL.md` dosyasını `.claude/skills/cvai-game-ui/SKILL.md` olarak koy.
3. Landing görselini `design/refs/landing.png` olarak koy.

Her prompttan sonra Claude Code'un raporunu bana getir, rubriğe göre kontrol edelim.

**Sıra (hızlı teslim):** Faz 0 → 1 → 3 → 2 → (5 ve 6 paralel) → 4 → 7 → 9 → 8.

Ders lab'ları (Week 9 MCP, Week 10 LangGraph, Week 12 Memory notebook'ları ve PDF'leri) `docs/course-labs/` altına konur. Faz 0 bunları okuyup `docs/LAB_PATTERNS.md` çıkarır, sonraki fazlar bu desenleri kullanır.
Backend (B) ve Frontend (F) promptlarını iki ayrı Claude Code oturumunda paralel yürütebilirsin.

---

## Faz 0 — Temizlik ve kurallar

```
docs/PROJE_PLANI.md dosyasını baştan sona oku. Bu projenin tek doğru kaynağı o.
Faz 0'ı uygula:
1. Plan 1. bölümdeki repo düzenini uygula. CvMatch'i archive/ altına taşı ama işe yarar mantık varsa önce bana listele.
2. Hızlı hatalar: capabilities.py'deki career_recommendation kaydına skill_matching bağımlılığını ekle; LLM/ testlerinin eski sanal ortam yolu sorununu çöz ve testleri yeniden çalıştır.
3. Repo köküne plan 8. bölümdeki kurallarla bir CLAUDE.md yaz. Bu oturumda değiştirdiğin her şeyi AI_USAGE.md'ye kısa satırlarla kaydet.
4. Tek GitHub Actions workflow'u kökte .github/workflows altına taşı, tüm Python ve web testlerini çalıştırsın.
5. docs/course-labs/ altındaki ders notebook'larını (LangGraph, MCP, Memory) oku. Her lab'da kullanılan API'leri, sınıfları ve isimlendirmeyi docs/LAB_PATTERNS.md'ye kısa bir özet olarak yaz. Plan 7.5'teki eşleşme tablosunun lab'larla gerçekten uyuştuğunu kontrol et, uyuşmayan yer varsa bana söyle. Bundan sonraki fazlarda bu desenler kullanılacak.
6. Ortamı doğrula: langgraph, langgraph-checkpoint-postgres, mcp ve psycopg kurulu mu? .env'de GEMINI_API_KEY, Supabase URL/anahtarları ve Postgres bağlantı dizesi var mı (değerleri yazdırma, sadece var/yok söyle)? Ollama kurulu mu?
Önce plan modunda ne yapacağını listele, onayımdan sonra uygula. Sonunda: ne değişti, hangi testler geçti, eksik ortam değişkenleri, lab desenleri özeti ve ne kaldı.
```

---

## Faz 1 (B) — Executor ve ajanlar

```
docs/PROJE_PLANI.md 1. ve 3. bölümleri oku. Faz 1'i uygula:
1. Executor'ı LangGraph StateGraph olarak yaz (orchestrator/graph.py). Router'ın topolojik planı state'e yazılsın; koşullu kenarlar planı aşama aşama uzman düğümlere yönlendirsin; her aşamanın çıktısı state'te sonrakine taşınsın; hata olursa bir kez yeniden denesin; her adım agent_runs'a (anonim özetle) yazılsın. Mevcut ajanları silme, düğüm olarak sarmala. Graf için memory_load (başta) ve memory_write/reflection (sonda) düğümlerinin yerini şimdiden boş bırak, Faz 3'te dolduracağız. POST /v1/run ucu ekle (user_id ve thread_id alsın). Grafın Mermaid çizimini docs/graph.md'ye kaydet (rapor için).
2. Knowledge ajanı: mevcut ResearchAgent'ı sarmalayarak kayda bağla.
3. Yeni ajanlar: Job (metin/görsel/PDF ilan ayrıştırma, Gemini vision), Matching (plandaki ağırlıklarla DETERMİNİSTİK ATS puanı + keyword stuffing cezası + embedding ile eşanlamlı beceri eşleme; isim/yaş/cinsiyet puana girmez), Writer (sadece kullanıcının verdiği bilgiler), Critic (Writer çıktısındaki her iddianın girdide kaynağını arar, kaynaksız varsa Writer'a geri gönderir, en fazla 2 tur), Advisor, Interview.
4. Bütün LLM çıktıları Pydantic şemalı olsun. Prompt'ları koda gömme, prompts/<ajan>/v1.md dosyalarına taşı (Faz 3'te sürümleme için).
5. Her ajan için sahte LLM'li birim testleri ve /v1/run için uçtan uca 3 senaryo testi yaz (ilk CV, ilana göre uyarlama, ATS eşleştirme).
Önce plan modunda dosya listesi ve arayüzleri göster. Sonunda rapor ver ve AI_USAGE.md'yi güncelle.
```

## Faz 2 (B) — MCP, API, RAG

```
docs/PROJE_PLANI.md'yi oku, Faz 2'yi uygula:
1. Resmi Python mcp SDK (FastMCP) ile mcp_server/ altında bir MCP sunucusu yaz. Araçlar: rag_search, parse_resume, parse_job, score_match, esco_lookup, list_jobs, get_examples.
2. Ajanlar bu araçları doğrudan import ederek DEĞİL, MCP istemcisi üzerinden çağırsın (stdio). Gerçek bir MCP entegrasyonu olduğu raporda gösterilebilmeli. Sunucunun Claude Desktop'a nasıl bağlanacağını README'ye yaz.
3. ESCO API istemcisi: beceri adlarını normalize etsin, sonuçları diskte önbelleğe alsın. Türkçe desteğini kontrol et ve bana söyle.
4. RAG korpusunu büyüt: CV yazımı, ATS kuralları, yetkinlik anlatımı, sektör bazlı beceri rehberleri. En az 30 doküman. Kaynakları açık lisanslı olsun ya da kendimiz yazalım, her dokümanın kaynağını corpus/SOURCES.md'ye yaz.
5. Supabase'e plandaki 4.4 şemasıyla (profiles dahil) migration ve 25–30 KURGUSAL şirket ilanı seed'i yaz (gerçek şirket yok). pgvector eklentisini aç.
Sonunda: 4 entegrasyonun (LLM, RAG, MCP, API) her biri için çalıştığını gösteren komut ve çıktı örneği ver.
```

## Faz 3 (B) — Hafıza ve öğrenme (hocanın vurguladığı kısım)

```
docs/PROJE_PLANI.md 5. bölümü baştan sona oku. Dersin Week 12 lab'ındaki LangGraph hafıza desenini birebir uygula:
1. Kısa süreli + kalıcı hafıza: grafı langgraph-checkpoint-postgres PostgresSaver ile derle (Supabase Postgres bağlantısı, .env'den). thread_id = CV oturumu. Mesajlar belli bir token sınırını geçince trim_messages + eski mesajları özetleyen summarize düğümü çalışsın.
2. Uzun süreli semantik hafıza: PostgresStore (pgvector indeksli, embedding ile semantic search). Namespace ("memories", user_id). Ajanlara lab'daki gibi upsert_memory(content, context, memory_id=None) ve delete_memory(memory_id) araçlarını bind_tools ile ver. memory_load düğümü store.search ile en ilgili kayıtları çekip system prompt'a "Kullanıcı hakkında bildiklerin" olarak eklesin. Hassas veri (sağlık, din, siyasi görüş vb.) yazılmasın; bu kural memory prompt'unda olsun.
3. Epizodik hafıza: namespace ("episodes", agent_name). Her /v1/run sonunda reflection düğümü görevi, yapılanı, sonucu (ATS öncesi/sonrası) ve geri bildirimi özetleyip yazsın. Writer ve Advisor benzer görevlerde en iyi 2-3 epizodu few-shot olarak alsın.
4. Prosedürel hafıza ve öğrenme: prompt_versions tablosu, geri bildirim uçları (👍/👎 epizoda yazılır), "yeni prompt sürümü sadece ayrılmış test setinde Wilcoxon p<0.05 ile daha iyiyse aktif olur" kapısı, router hata örneklerinden öğrenme.
5. API: GET /v1/memories?user_id=… ve DELETE /v1/memories/{id} (arayüzdeki "Hakkımda hatırlananlar" için). Profil verisini profiles tablosundan, hafızayı store'dan döndür.
6. Testler: hafızanın restart sonrası korunduğu, upsert'in çelişen bilgiyi güncellediği, silinen hafızanın geri gelmediği, farklı user_id'lerin birbirinin hafızasını göremediği.
7. Deney scriptleri: hafıza açık/kapalı ve epizodik açık/kapalı karşılaştırması (plan 6. bölüm), sonuçlar eval/results/ altına.
Önce plan modunda göster. Sonunda 5 hafıza türünün her biri için hangi dosya/fonksiyonda olduğunu ve çalıştığını gösteren örnek çıktıyı tablo olarak ver.
```

## Faz 4 (B) — Ölçüm

```
docs/PROJE_PLANI.md 6. bölümü uygula. eval/ altında: veri setleri (60 CV–ilan çifti şablonu: etiket sütunlarını biz dolduracağız; 50 router isteği; 50 RAG sorusu), her ölçüm için script, 5 tekrarlı koşu, ort ± std, bootstrap %95 GA, Spearman, Cohen κ, Wilcoxon, recall@k/MRR, adalet testi (isim/cinsiyet/yaş değiştirerek). Sonuçlar eval/results/*.json; agent-lab-web değerlendirme sayfası bu dosyaları okusun; her grafiği rapor için PNG olarak da kaydet. Sahte CV'ler kurgusal kişilerle üretilsin.
```

---

## Faz 5 (F) — Tasarım sistemi ve landing

```
docs/PROJE_PLANI.md 2.1 ve 4.2'yi, .claude/skills/cvai-game-ui/SKILL.md'yi ve design/refs/landing.png'yi oku. crux-web'de Faz 5'i uygula:
1. Tasarım token'ları, fontlar, PixelButton, PixelPanel, SceneTransition (kararma), SoundManager (howler, sprite, ses aç/kapa), Mascot bileşeni.
2. Landing: görseldeki iki panel, altında Lenis + GSAP ScrollTrigger ile 3–4 scroll sahnesi (Nasıl çalışır, Ajanlarımız, Verin sende, SSS).
3. Kimlik (plan 4.4): klasik login/register YOK. Site açılınca arka planda sessizce Supabase anonim oturumu açılsın. İlk CV kaydında veya ilk başvuruda, tek seferlik onay kutusuyla profiles satırı CV'den çıkan ad/soyad/iletişim bilgileriyle otomatik oluşsun. 4.4 şeması için tipler. Sağ üstteki "CV'lerim/Başvurularım" butonu sadece kullanıcının en az bir CV'si veya başvurusu varsa görünsün.
4. prefers-reduced-motion ve klavye erişimi baştan olsun.
Görsel tasarım için frontend-design skill'in varsa onu da kullan. Önce bileşen listesi ve sayfa yapısını plan modunda göster. Bitince ekran görüntüsü al ve rapor ver.
```

## Faz 6 (F) — ATS Simülasyonu

```
docs/PROJE_PLANI.md 2.3 ve 4.3'ü ve cvai-game-ui skill'ini oku. ATS Simülasyonu akışının tamamını uygula: CV var/yok ayrımı, oyunsu sürükle-bırak (sesli), kural tabanlı chatbot (AI çağrısız; uzunluk/bölüm/doluluk kuralları), karanlık ilan listesi (kartlar puan sırasıyla tek tek, ATS halkası), modal chatbot (açıkken arka plan inert), Detaylı gör paneli, <50 puan uyarısı (Advisor), başvuru sonucu ekranı (rozetler, AI yorumu, "Bu ilana göre CV'mi iyileştir" butonu), Başvurularım kenar listesi, kaydet/sil/ana sayfa butonları, tekrar girişte "Eski CV'mle başvur / Başvurularımı gör / Yeni CV yükle". Backend'e /v1/run üzerinden bağlan. Akışı bir state machine (XState veya useReducer) ile yaz. Playwright ile uçtan uca bir test ekle.
```

## Faz 7 (F) — CV Oluştur

```
docs/PROJE_PLANI.md 2.2'yi oku. Sırayla uygula: C (ilana göre bölünmüş ekran), B (sohbet + ses girişi + dosya yükleme + canlı önizleme), A (Interview ajanıyla 2D pixel senaryo simülasyonu, her yetkinlik kullanıcı onayıyla). CV şablonu HTML + PDF dışa aktarma. Kaydedilen CV'ler resumes tablosuna source alanıyla yazılsın. Critic ajanı uydurma tespit ederse kullanıcıya gösterilsin.
```

## Faz 8–9

```
Faz 8: CV'lerim/Başvurularım ekranı (tarihli kartlar, açılma animasyonu, sil/indir/başvur), landing 3D hero (lazy, mobilde kapalı), mobil uyum, performans.
Faz 9: Bütün akışlar için uçtan uca test, CI yeşil, adalet testi sonuçları, rapor için docs/screenshots/ altına her ana ekranın görüntüsü, 5 dakikalık demo senaryosu (docs/DEMO.md).
```

# HireBit — Proje Planı (SENG360 Agentic AI, Part 2)

> Bu dosya projenin tek doğru kaynağıdır. Repo köküne `docs/PROJE_PLANI.md` olarak koy.
> Claude Code her fazda önce bu dosyayı okur, sonra ilgili fazı uygular.

---

## 0. Hedef ve not stratejisi

Ürün: Türkçe, oyun hissi veren, **tamamen ücretsiz** bir CV hazırlama ve ATS simülasyonu sitesi.
Arka planda **çok ajanlı** bir yapay zekâ sistemi çalışıyor.

Hocanın rubriğine göre %70+ ve %80+ için şartlar ve bunları karşılayan parçalar:

| Rubrik şartı | Projede karşılığı |
|---|---|
| Multi-agent + master agent alt görev dağıtır | Orchestrator → plan → **Executor** aşama aşama çalıştırır (Faz 1) |
| **LLM** | Gemini (ücretsiz katman), Claude opsiyonel |
| **RAG** | Mevcut Chroma + BM25 + RRF; korpus CV/ATS rehberleriyle büyütülür (Faz 2) |
| **MCP** | Kendi MCP sunucumuz; ajanlar araçları MCP üzerinden çağırır (Faz 2) |
| **API** | ESCO beceri API'si + Supabase + kendi FastAPI uçlarımız (Faz 2) |
| Prompt engineering | Sürümlü, şemalı (Pydantic) prompt'lar |
| Ajanlar öğrenir / kendini geliştirir | Geri bildirim + epizodik hafıza + prompt sürümü A/B ve test seti kapısı (Faz 3) |
| **Hafıza (derste vurgulandı, Week 12 lab)** | Kısa süreli + kalıcı (LangGraph checkpointer), uzun süreli semantik (PostgresStore, `upsert_memory`/`delete_memory`), epizodik, prosedürel (Faz 3) |
| Test + istatistik | 50+ vaka, tekrarlı koşu, ort. ± std, %95 GA, Spearman, Wilcoxon (Faz 4) |
| %80+: etki + etik | Adalet (bias) testi, uydurma deneyim yasağı, KVKK, silme hakkı (Faz 9) |

**Öncelik kuralı:** Önce notu getiren backend ve ölçüm, paralelinde arayüz. 3D ve süsler en son.

---

## 1. Repo düzeni ve çatı (KESİN KARAR)

**Ajan çatısı: LangGraph.** Dersin lab'ları LangGraph kullanıyor, hoca da bunu bekliyor.
- Henüz yazılmamış olan Executor, **LangGraph `StateGraph`** olarak yazılır. Mevcut ajanlar bu grafın düğümleri olur.
- Mevcut ajan kodları atılmaz, düğüm olarak sarmalanır.
- Hafıza için LangGraph'ın kendi yapıları kullanılır: `PostgresSaver` (checkpointer) ve `PostgresStore`. Bağlantı Supabase'in Postgres'ine yapılır, yani ek bir servis gerekmez.

Klasörler (Faz 0'da birleştirildi, tek ürün: HireBit):

- `ai-service/` (Python, FastAPI, ajanlar) → **ana backend**. Kod `src/cvai/` altında, RAG `src/cvai/knowledge/` içinde.
- `web/` (Next.js + Supabase) → **ana ürün sitesi**.
- `panel/` → **ajan izleme ve değerlendirme paneli** (rapor ekran görüntüleri buradan).
- `ai-service/eval/` → değerlendirme kodu ve `promptevals` aracı.

---

## 2. Ürün akışları (ekran ekran)

### 2.1 Ana sayfa (landing)
- Üstte iki büyük panel: **CV OLUŞTUR** ve **ATS SİMÜLASYONU** (referans: `design/refs/landing.png`).
- Butona basınca: tok "click" sesi → buton aşağı basılır → ekran yavaşça kararır → yeni sahne açılır.
- Aşağı kaydırınca **scroll-based** anlatım: "Nasıl çalışır?", "Ajanlarımız", "Gizlilik", SSS. Sahneler sabitlenip (pinned) içerik akar.
- Sağ üst: **CV'lerim / Başvurularım** butonu. **Sadece ilk CV kaydı veya ilk başvurudan sonra görünür.**

### 2.2 CV OLUŞTUR → 3 seçenek ekranı

**A) "İlk CV'm / Hiç yapmadım" → Kişisel Yetkinlik Simülasyonu**
- Eğlenceli, oyun gibi akış. Interview Agent kısa sorular sorar: okul, bölüm, ilgi alanları, gönüllü işler, projeler.
- İş deneyimi yoksa **durum senaryoları** oynanır: "Takım arkadaşın teslim tarihini kaçırdı, ne yaparsın?"
  - 2D pixel sahneler, seçenekli kartlar.
- Cevaplar yetkinliklere çevrilir: iletişim, takım çalışması, problem çözme, liderlik, uyum.
  - Her yetkinlik **kullanıcıya onaylatılır**, onaysız CV'ye girmez.
  - Ekranda not: "Bu psikolojik bir test değildir."
- Sonunda Writer Agent CV'yi oluşturur → önizleme → kaydet / PDF indir.

**B) "Bilgilerim var, AI'ya anlatacağım" → Sohbet**
- Chatbot ilk mesajda söyler: "Başvurmak istediğin bir ilan varsa şartlarını da yazarsan ATS puanın daha yüksek olur."
- Kullanıcı şunlardan birini yapabilir:
  - yazar,
  - **sesli anlatır** (tarayıcı Web Speech API, ücretsiz),
  - eski CV'sini yükler (PDF/DOCX/görsel),
  - komut verir: "şunu ekle", "daha profesyonel yap", "bilgilerimi güzel formatta hazırla".
- Canlı CV önizlemesi yanda güncellenir.

**C) "İlana göre CV" → Bölünmüş tam ekran**
- **Sol:** İlan alanı. Ekran görüntüsü, yapıştırılmış metin veya dosya kabul eder.
  - Yüklenince Job Agent ayrıştırır, alan "tamamlandı" animasyonuyla kilitlenir.
- **Sağ:** CV alanı. Yükleme ya da yazma; tamamlanınca aynı animasyon.
- İkisi bitince alttan **prompt alanı** açılır:
  - Hazır öneri butonu: "CV'ni inceleyip bu ilana göre en yüksek skoru alacak şekilde hazırlamamı ister misin?"
  - veya serbest prompt.
- Sonuç: öncesi/sonrası ATS puanı ve değişiklik listesi.
  - **Kural:** Sadece var olan bilgiler yeniden düzenlenir veya vurgulanır. Deneyim uydurulmaz.
  - Eksik beceriler "eksik" olarak gösterilir, CV'ye eklenmez.

### 2.3 ATS SİMÜLASYONU

1. **CV yok** → "Önce CV oluşturalım" → 2.2'ye gider.
   **CV var** → oyun gibi yükleme alanı.
   - Sürükleme başlayınca ses, bırakınca "tak" sesi ve parçacık efekti.
   - Daha önce kaydettiği CV'ler varsa "Kayıtlı CV'mi kullan" seçeneği.
2. Butonlar: **"CV'yi gönder, mevcut ilanlarla eşleştir"** ve **"Yeni CV yükle"**.
3. Onaylayınca **tatlı chatbot** animasyonla gelir. Mesajlar tek tek, yazıyor animasyonuyla.
   - **Bu mesajlar AI harcamaz**, kural tabanlıdır (bkz. 4.3).
   - Örnek: "CV'ni inceliyorum…" → uzunluk/doluluk yorumu → "Sana en uygun ilanları buldum, görmek için tıkla!"
4. **İlan listesi (karanlık ekran):**
   - Kartlar en yüksek puandan en düşüğe doğru **tek tek** gelir.
   - Her kartta: şirket adı, pozisyon (ör. Software Engineer, Backend Developer, Marketing Analyst) ve **ATS halkası**.
   - Halka 0'dan sayarak dolar. Renk kırmızıdan sarıya, oradan yeşile kayar.
   - Hover: çerçeve parlar. Ortada yarı saydam arka planla iki buton: **"Başvur"** ve **"Detaylı gör"**.
   - Hepsi dizildikten sonra chatbot köşeden gelir: "İlanları senin için sıraladım, en yüksek puanlılara başvurman daha mantıklı olabilir."
   - **Chatbot açıkken ekranın geri kalanı tıklanamaz** (modal + odak kilidi). Chatbot'un butonuyla kapanır.
5. **Detaylı gör** → sağdan panel kayar: şirket açıklaması, çalışan sayısı, kuruluş yılı, aranan özellikler.
6. **Başvur**:
   - Puan **< 50** ise önce Advisor Agent sorar: "Puanın düşük, senden önce daha uygun adaylar olabilir. Yine de başvurmak ister misin?"
   - **Başvuru sonucu ekranı**: klasik veri tablosu değil, sade ve oyun gibi.
     - Eşleşen beceriler (yeşil rozetler), eksik beceriler (gri, kilitli rozetler)
     - Büyük puan
     - Kısa AI yorumu
     - **"Bu ilana göre CV'mi iyileştir"** butonu → 2.2-C'ye ilan ve CV dolu gider
   - Sol kenar: **Başvurularım** listesi (birden fazla başvuru varsa).
   - Butonlar:
     - Diğer ilanlar
     - Ana sayfa
     - Yeni simülasyon (CV değiştir)
     - CV'lerimi gör
     - **CV'mi kaydet ve ana sayfaya dön**
     - **CV'mi sil ve ana sayfaya dön** (küçülüp kaybolma animasyonu)
   - Bilgi notu: "Simülasyonun silinmez; eski CV'nle ana sayfadan tekrar başvurabilirsin."
7. Kullanıcı simülasyona sonradan tekrar girerse:
   - **"Eski CV'mle yeni işe başvur"**
   - **"Başvurularımı gör"**
   - **"Yeni CV yükle"**

### 2.4 CV'lerim / Başvurularım (sağ üst)
- CV'ler doğrudan açık görünmez. Kartlarda **tarih + başlık + kaynak** yazar (Oluşturuldu / Yüklendi / İlana göre).
- Tıklayınca kart açılma animasyonuyla detay gelir.
- Her CV için: görüntüle, PDF indir, bu CV ile başvur, sil.
- Başvurular: şirket, pozisyon, puan, tarih. Tıklayınca sonuç ekranı açılır.
- **Hakkımda hatırlananlar:** Ajanların uzun süreli hafızasındaki maddeler listelenir, her biri tek tek silinebilir (bkz. 5.1).
- **Profil kartı:** Ad, soyad ve ilk kayıt tarihi gösterilir (CV'den otomatik gelir, login yoktur).

### 2.5 Genel
- Sayfa tek ekran olmak zorunda değil. Altta açıklama bölümleri olabilir.
- Ses aç/kapa butonu her zaman görünür, tercih hatırlanır.
- `prefers-reduced-motion` açıksa animasyonlar sadeleşir.
- Mobilde 3D kapanır.

---

## 3. Ajan mimarisi

```
                        Kullanıcı isteği (UI)
                                │
                     ┌──────────▼──────────┐
                     │  ORCHESTRATOR       │  hedefi anlar, yetenek seçer,
                     │  (master agent)     │  bağımlılık grafiği → aşamalı plan
                     └──────────┬──────────┘
                     ┌──────────▼──────────┐
                     │  EXECUTOR           │  aşamaları çalıştırır, çıktıları
                     │                     │  sonraki aşamaya taşır, hata/yeniden dene
                     └──────────┬──────────┘
   ┌────────┬────────┬──────────┼─────────┬─────────┬─────────┬─────────┐
Interview  Resume   Job      Matching   Writer    Critic   Advisor  Knowledge
 Agent     Agent    Agent     Agent     Agent     Agent    Agent    (ResearchAgent)
   │         │        │         │         │         │        │         │
   └─────────┴────────┴─── MCP araçları ──┴─────────┴────────┴─────────┘
        rag_search · parse_resume · parse_job · score_match · esco_lookup
        list_jobs · save_resume · get_examples (hafıza)
```

| Ajan | Görev | LLM mi kod mu? |
|---|---|---|
| Orchestrator | Hedef → yetenek seçimi → doğrulama → topolojik plan | LLM + kod |
| **Executor** (yeni, LangGraph `StateGraph`) | Planı aşama aşama çalıştırır, koşullu kenarlarla uzman düğümlere yönlendirir, bağlamı state'te taşır, `agent_runs`'a yazar | Kod |
| **Memory düğümleri** (yeni) | Başta: kullanıcı hafızasını ve benzer epizodları çeker. Sonda: yeni gerçekleri `upsert_memory` ile yazar, epizodu yansıtma (reflection) ile kaydeder | LLM + kod |
| Interview (yeni) | İlk kez CV yapana soru sorar, senaryo cevaplarını yetkinliğe çevirir | LLM |
| Resume (var) | CV sınıflandır / ayrıştır → JSON Resume şeması | LLM + kod |
| Job (yeni) | İlanı metin/görsel/PDF'ten ayrıştırır: zorunlu/tercih beceriler, deneyim, eğitim | LLM (görsel için Gemini vision) |
| Matching (yeni) | **ATS puanı deterministik koddur**, LLM değil. Beceriler ESCO ile normalize edilir, eşanlamlılar embedding ile bulunur | Kod + embedding |
| Writer (yeni) | CV üretir veya ilana göre uyarlar. Sadece kullanıcının verdiği bilgilerle | LLM |
| Critic (yeni) | Writer çıktısındaki her iddianın kullanıcı girdisinde kaynağı var mı kontrol eder. Uydurma varsa reddeder → Writer tekrar yazar | LLM + kod |
| Advisor (Career) | Başvuru sonucu yorumu, düşük puan uyarısı, kariyer tavsiyesi | LLM |
| Knowledge (ResearchAgent sarmalanır) | RAG: CV yazım, ATS kuralları, sektör rehberleri | RAG + LLM |

### ATS puanı formülü (başlangıç; Faz 4'te kalibre edilir)

| Bileşen | Ağırlık |
|---|---|
| Zorunlu beceri kapsamı | %45 |
| Tercih edilen beceri kapsamı | %15 |
| Deneyim yılı uyumu | %15 |
| Eğitim uyumu | %10 |
| Anahtar kelime / anlamsal benzerlik | %10 |
| Format (bölümler, iletişim bilgisi, uzunluk) | %5 |

**Anahtar kelime doldurma (keyword stuffing) cezası:** Aynı terim anormal sıklıkta geçiyorsa puan düşer.

**İsim, yaş, cinsiyet, fotoğraf, adres puana hiç girmez.** Bu, adalet testinin konusu.

---

## 4. Teknik yığın (hepsi ücretsiz)

### 4.1 Backend
- Python, FastAPI (mevcut)
- **LangGraph**, `langgraph-checkpoint-postgres` (PostgresSaver + PostgresStore), Supabase Postgres + **pgvector** (hafızada anlamsal arama)
- Gemini API ücretsiz katmanı. Limitler değişebilir, bu yüzden önbellek ve gereksiz çağrı yok.
- Opsiyonel: **Ollama + llama3.1:8b** (lab'daki `ChatOllama` ile aynı). Yerel ve ücretsiz bir yedek LLM. Değerlendirmede Gemini ile karşılaştırılır; bu, rubrikteki "algoritma deneyleri" maddesine katkı sağlar.
- Embedding: Gemini `gemini-embedding-001`, 768 boyut (ücretsiz katman). Yerel model ~1,26 GB bellek istediği için seçilmedi
- Chroma + BM25 + RRF (mevcut)
- MCP: resmi Python `mcp` SDK (2.x'te sunucu sınıfı `MCPServer`)
- ESCO API (AB beceri taksonomisi, anahtarsız). Türkçe desteği kontrol edilmeli; yoksa İngilizce beceri adlarıyla eşlenir.
- PDF/DOCX okuma: `pypdf` / `python-docx`

### 4.2 Frontend
- Next.js + TypeScript + Tailwind (web)
- Animasyon:
  - **Motion (Framer Motion)**: UI geçişleri
  - **GSAP + ScrollTrigger**: scroll sahneleri
  - **Lenis**: yumuşak kaydırma
- 3D: **React Three Fiber + drei**. Sadece landing hero'da (voxel/pixel CV). Lazy-load, mobilde kapalı.
- Ses: **howler.js**. Sesler **Kenney.nl** (CC0) veya jsfxr ile üretilir.
- Font: başlık ve butonlarda **Pixelify Sans** veya **Silkscreen**, gövde metninde okunaklı mono (**Space Mono** / **IBM Plex Mono**). Hepsi Google Fonts, OFL.
- Sürükle-bırak: `react-dropzone`
- PDF çıktı: HTML CV şablonu → `@react-pdf/renderer` veya yazdırma CSS'i
- Ses girişi: Web Speech API (desteklenmezse yazıya düşer)

### 4.3 Kural tabanlı chatbot mesajları (AI harcamaz)

| Kontrol | Eşik → mesaj tonu |
|---|---|
| Sayfa sayısı | 1: ideal · 2: "biraz uzun" · 3+: "epey uzun, kısaltalım mı?" |
| Kelime sayısı | < 200: "çok kısa, kendini anlatmaya yer var" · 400–800: ideal |
| Zorunlu bölümler | İletişim, eğitim, deneyim/projeler, beceriler. Eksik olanı tatlı dille söyle |
| Ölçülebilir başarı | Rakam/yüzde var mı? Yoksa ipucu ver |
| E-posta / telefon | Yoksa uyar |

Her durum için 3–4 farklı cümle olsun, rastgele seçilsin. Böylece tekrar etmez.

### 4.4 Veri modeli (Supabase, ücretsiz)
**Kullanıcı kimliği (klasik login/register YOK):**
- Site açılınca arka planda sessizce **Supabase anonim oturumu** açılır. Ekranda giriş formu yoktur. Kimlik tarayıcıda saklanır.
- Kullanıcı **ilk CV'sini kaydettiğinde veya ilk başvurusunu yaptığında** `profiles` satırı otomatik oluşur.
  - Ad, soyad, e-posta, telefon ve şehir CV'den çıkarılır, tarih eklenir.
  - O anda bir kez kısa bir onay kutusu gösterilir: "Bilgilerim tekrar kullanmak için kaydedilsin." Bu KVKK için gerekli.
- **Anahtar `user_id`'dir, ad-soyad değildir** (aynı isimde iki kişi olabilir). Aynı `user_id` hafıza namespace'i olarak da kullanılır.
- Sınır: kullanıcı başka tarayıcıdan girerse kayıtlarını görmez. Raporda "gelecek iş: e-posta ile sihirli bağlantı (magic link)" olarak yazılır.

Tablolar:

| Tablo | Alanlar / not |
|---|---|
| `profiles` | user_id, first_name, last_name, email, phone, city, consent_at, created_at, last_seen_at |
| LangGraph tabloları | `PostgresSaver` (checkpoints) ve `PostgresStore` (store) tablolarını kendisi oluşturur. Uzun süreli hafıza ve epizodlar burada tutulur |

Diğer tablolar:

| Tablo | Alanlar / not |
|---|---|
| `resumes` | id, user_id, title, source (created/uploaded/tailored), data (JSON Resume), file_path, ats_snapshot, created_at, deleted_at |
| `jobs` | **Kurgusal şirketlerle tohumlanmış 25–30 ilan**: company, title, description, required_skills, preferred_skills, min_years, education, company_size, founded_year, embedding |
| `applications` | id, user_id, resume_id, job_id, ats_score, breakdown (JSON), advisor_comment, created_at |
| `feedback` | user_id, target_type, target_id, rating (+1/−1), comment |
| `agent_runs` | Mevcut `ai_runs`. Plan, aşamalar, gecikme, token, hata |
| `prompt_versions` | agent, version, text, eval_metrics, is_active |

- Storage: `cvs` bucket.
- RLS: kullanıcı sadece kendi satırlarını görür.
- **"Sil" gerçekten siler:** dosya + satır (KVKK).
- İlanlardaki şirketler **kurgusaldır**, gerçek şirket taklit edilmez. Arayüzde "Simülasyon ilanı" etiketi bulunur.

---

## 5. Hafıza ve öğrenme (Faz 3), dersin Week 12 lab konularına uyumlu

### 5.1 Hafıza türleri

| Tür (lab'daki adı) | Ne tutar | Nasıl yapılır (LangGraph) | Projede ne işe yarar |
|---|---|---|---|
| **Kısa süreli hafıza + bağlam yönetimi** (Short-term memory and context management) | Aktif sohbetin mesajları ve ara sonuçlar | Graf state'i + `thread_id` (bir CV oturumu = bir thread). Uzun sohbette `trim_messages` ve eski mesajları özetleyen bir **summarize düğümü** | CV sohbetinde "az önceki deneyimi kısalt" denince neyin kastedildiğini bilir |
| **Kalıcı hafıza** (Persistent Memory in LangGraph) | Thread'lerin yeniden başlatmadan sonra da sürmesi | `PostgresSaver` checkpointer, Supabase Postgres | Sayfa yenilense ya da kullanıcı ertesi gün gelse de yarım kalan CV sohbeti kaldığı yerden devam eder |
| **Uzun süreli semantik hafıza** (Long-term semantic memory for facts and preferences, PostgreSQL EX1/EX2) | Kullanıcı hakkındaki gerçekler ve tercihleri | `PostgresStore` + pgvector indeksi, namespace `("memories", user_id)`. Ajana lab'daki gibi **`upsert_memory` / `delete_memory` araçları** verilir. Her ajan düğümünün başında `store.search(namespace, query=…, limit=20)` çalışır, sonuçlar system prompt'a "Bildiklerin" olarak eklenir | "Hedef pozisyon: backend", "CV'm 1 sayfa olsun", "Python ve React biliyor", "resmi dil tercih ediyor". Yeni CV'de, Advisor yorumunda ve ilan sıralamasında kullanılır |
| **Epizodik hafıza** (Episodic memory and learning from past runs) | Geçmiş çalıştırmaların özeti: görev, yapılan, sonuç, ATS değişimi, kullanıcı geri bildirimi | Namespace `("episodes", agent_name)`. Her çalışmanın sonunda bir **reflection düğümü** "ne işe yaradı, ne yaramadı" diye yazar. Benzer görevde en iyi 2–3 epizod few-shot olarak gelir | Writer şunu öğrenir: "İlana göre uyarlamada eşleşen becerileri en üste taşımak ATS'yi ortalama +15 artırdı." Sonraki uyarlamada önce bunu dener |
| **Prosedürel hafıza** (lab'larda yok, projenin eklemesi) | Ajanın kendi talimatları | `prompt_versions` + test seti kapısı (5.2) | Critic, Writer'ı sık reddediyorsa Writer prompt'u güncellenir. Testte daha iyiyse aktif olur |

**Hafızanın görünür olması (demo ve etik için):**
- Chatbot tekrar gelen kullanıcıyı hatırlar: "Tekrar hoş geldin Ali! Geçen sefer backend ilanlarına bakmıştın." Bu mesaj AI çağrısı yapmaz, hafızadan okur.
- "CV'lerim" ekranında **"Hakkımda hatırlananlar"** listesi bulunur. Kullanıcı her maddeyi görebilir ve silebilir (`delete_memory`). Bu şeffaflık ve KVKK gereğidir.
- Çelişen bilgi yeni bir kayıt olarak eklenmez, aynı anahtarla güncellenir (upsert).
- Hafızaya sadece kullanıcının kendi verdiği bilgiler yazılır. Hassas veri (sağlık, din vb.) yazılmaz; bu kural memory prompt'unda açıkça yazar.

### 5.2 Öğrenme mekanizması

1. **Geri bildirim:** Her AI çıktısının yanında 👍/👎 (CV bölümü, Advisor yorumu, chatbot sohbeti). Geri bildirim, ait olduğu epizoda puan olarak yazılır.
2. **Epizodik few-shot:** 👍 alan ve ATS'yi artıran epizodlar öncelikli olarak çekilir.
3. **Prompt sürümleri + kapı:**
   - Yeni prompt sürümü, ayrılmış test setinde eski sürümle karşılaştırılır.
   - **İstatistiksel olarak anlamlı biçimde iyiyse** (Wilcoxon, p < 0.05) aktif olur, değilse reddedilir.
4. **Router öğrenmesi:** Yanlış yönlendirilen istekler etiketlenir ve router prompt'una örnek olarak eklenir.
5. **ATS kalibrasyonu:** Etiketli CV–ilan çiftleriyle ağırlıklar grid search ile ayarlanır.

Raporda "öncesi / sonrası" grafiği bu fazdan gelir.

---

### 5.3 Gözlemlenebilirlik ve kendini onarma (hocanın ders içi geri bildirimi, 2026-12-18)

Hocanın istediği: sistem kara kutu olmasın; hata, yavaşlık ve internet kesintisi görülebilsin; log'ları analiz edip sorunu raporlayan bir ajan olsun; sistem kendi hatalarından iyileşsin; kalite analizi yapılsın.

| İstek | Karşılığı |
|---|---|
| Hata nereye düşer? | `logs/service.jsonl` (JSON satırları, istek kimliği, route, durum, süre), `ai_runs` + `agent_steps` + `run_quality`, panel `/operations` |
| Yavaşlık, internet yok | Ajan başına p50/p95; canlı kontroller (internet, Gemini anahtarları, veritabanı); ağ yokken hızlı hata |
| Log analiz ajanı | `monitoring/analyzer.py`: ölçüm ve teşhis kodla, kök neden özeti isteğe bağlı olarak LLM ile. Model yalnızca bulguları okur, yeni bulgu ekleyemez |
| Kendini geliştirme | Devre kesici, tasarruf modu, prompt iyileştirme kaydı (Wilcoxon kapısına bağlı). Her önlem sonraki çalıştırmalarla doğrulanır |
| Kalite analizi | Çalıştırmaların kalite sinyalleri (Critic silmeleri, yazım puanı değişimi, yönlendirici yedeği, boş sonuç) ve hata enjeksiyonu deneyi (`evaluate.py ops`) |

Kullanıcı girdisinden kaynaklanan sonuçlar (taranmış PDF, CV olmayan belge) hata oranına girmez, ayrı gösterilir.

---

## 6. Ölçüm ve istatistik (Faz 4)

| Ölçüm | Nasıl |
|---|---|
| ATS geçerliliği | 60 CV–ilan çifti. Grup üyeleri 1–5 arası uygunluk etiketler. ATS puanıyla **Spearman ρ** ve **%95 GA (bootstrap)** |
| Puayıcılar arası uyum | Etiketleyiciler arasında **Cohen κ / ICC** |
| Router doğruluğu | 50 etiketli istek → accuracy, karışıklık matrisi |
| RAG | 50 soru → **recall@k, MRR**, cevapta atıf oranı |
| Uydurma (halüsinasyon) oranı | Writer çıktısında Critic'in yakaladığı kaynaksız iddia yüzdesi, Critic'li vs Critic'siz |
| Tekrarlanabilirlik | Her deney 5 kez → ortalama ± std |
| Öğrenme etkisi | Prompt v1 vs v2 → eşleştirilmiş **Wilcoxon** testi |
| **Hafıza etkisi** | Tekrar gelen kullanıcı senaryosu (20 vaka), hafıza açık ve kapalı: sorulan soru sayısı, kullanıcı tercihine uyum oranı (1 sayfa, ton, hedef rol), ATS kazancı. Epizodik hafıza açık/kapalı Writer ATS artışı → Wilcoxon |
| Hafıza doğruluğu | Sohbetten çıkarılan gerçeklerin kesinlik/duyarlılık (precision/recall) oranı (elle etiketli 30 sohbet). Silinen hafızanın gerçekten geri gelmediği testi |
| **Uzmanlaşma eğrisi** (rubrik: "becoming an expert on a specific task") | Her ajan için çalışma sayısına göre başarı grafiği. Writer: ATS kazancı ve Critic red oranı. Router: doğruluk. Epizodik hafıza biriktikçe eğrinin iyileştiği gösterilir. Hafızasız baz çizgisiyle karşılaştırılır |
| **Genelleme** (rubrik: "generalize appropriately") | Ayarlar sadece yazılım ilanlarıyla yapılır. Test görülmemiş sektörlerde (pazarlama, finans, sağlık idari, lojistik) ve İngilizce CV/ilanlarla yapılır. Performans düşüşü raporlanır |
| İş birliği izi | Ajanlar arası mesaj sayısı, Writer↔Critic tur sayısı dağılımı, aşama başına süre (rapordaki graf ekran görüntüsü için) |
| LLM karşılaştırması (opsiyonel) | Gemini vs Ollama llama3.1:8b: Critic red oranı, gecikme, şema hatası oranı |
| **Adalet (bias)** | Aynı CV'de sadece isim/cinsiyet/yaş değişir (Ayşe/Mehmet vb.). ATS farkı 0 olmalı. Advisor yorumlarında ton farkı ölçülür |
| Maliyet / gecikme | Ajan başına ort. gecikme, LLM çağrı sayısı (ücretsiz katmanda kalma kanıtı) |

- Sonuçlar `eval/results/*.json` dosyalarına yazılır.
- panel'de grafiklenir.
- Rapor için PNG olarak dışa aktarılır.

---

## 7. Fazlar

İki paralel hat var. Backend hattı (B) ve Frontend hattı (F), ayrı Claude Code oturumlarında veya git worktree'lerde yürüyebilir.

| Faz | Hat | İçerik | Öncelik |
|---|---|---|---|
| 0 | — | Temizlik, kararlar, hızlı hatalar, CLAUDE.md, AI_USAGE.md | Zorunlu |
| 1 | B | LangGraph grafı (Executor) + `/v1/run`, Job, Matching, Writer, Critic, Advisor, Interview ajanları, Knowledge sarmalama | Zorunlu |
| 2 | B | MCP sunucusu + ajanların MCP istemcisi, ESCO, RAG korpusu 30+ doküman | Zorunlu |
| 3 | B | **Hafıza (5 tür) + öğrenme mekanizması**, LangGraph PostgresSaver/PostgresStore | Zorunlu, hocanın vurguladığı kısım |
| 4 | B | Ölçüm altyapısı + veri setleri + istatistik | Zorunlu |
| 5 | F | Tasarım sistemi, landing, geçişler, ses yöneticisi, Supabase şeması, anonim auth | Zorunlu |
| 6 | F | ATS Simülasyonu akışının tamamı | Zorunlu |
| 7 | F | CV Oluştur: C (ilana göre) → B (sohbet) → A (yetkinlik simülasyonu) | Zorunlu (A sadeleştirilebilir) |
| 8 | F | CV'lerim/Başvurularım, cila, mobil, reduced-motion, 3D hero | Wow |
| 9 | — | Uçtan uca test, CI, etik testleri, rapor ekran görüntüleri, demo senaryosu | Zorunlu |

**Hızlı teslim sırası (1–2 gün):** 0 → 1 → 3 → 2 → (5 + 6, paralel) → 4 → 7 (A sade) → 9 → 8.
Takvim sıkışırsa 8. faz (3D, cila) kesilir. Hafıza, 4 entegrasyon ve ölçüm kesilmez.

---

## 7.5 Ders lab'larıyla konu eşleşmesi

Lab notebook'ları `docs/course-labs/` altındadır. Lab'lardan **başlıklar ve ana konular** esas alınır; kodun birebir kullanılması şart değildir. Öncelik Part 2 rubriğidir (`docs/assignment/`).

| Lab (Week) | Projedeki karşılığı |
|---|---|
| My First Graph, Multiple inputs (W10) | `/v1/run` grafının state'i: user_id, thread_id, CV, ilan, hedef |
| Conditional Agent (W10) | Orchestrator → hangi uzman düğüme gidileceğinin koşullu kenarla seçilmesi |
| Sequential Agent (W10) | Plan aşamaları: Job → Resume → Matching → Advisor |
| Multiple Edges and Nodes using conditions (W10) | Executor'ın topolojik plana göre dallanması |
| Multi-Agent LangGraph with 2 agents using Ollama (W10) | Writer + Critic ikilisi (Ollama sağlayıcısıyla da çalışır) |
| LangGraph: Looping (W10) | Writer ↔ Critic döngüsü (en fazla 2 tur), ResearchAgent sorgu yenileme döngüsü |
| Generate Your MCP Server, MCP, TOOLS-MCP (W9) | `mcp_server/` araçları + ajanların MCP istemcisi |
| Agentic RAG: belge yeterli mi, sorguyu yeniden yaz (W11) | ResearchAgent: en fazla 2 arama, yetersizse "bilmiyorum" |
| Memory lab'ları (W12) | Bölüm 5.1: kısa süreli, kalıcı, semantik ve epizodik hafıza |

Bu tablo raporda da yer alır (Program Design bölümü).

---

## 8. Kurallar (CLAUDE.md'ye girecek)

- Arayüz dili Türkçe. Kod, değişken ve commit mesajları İngilizce.
- **Ücretli servis yok.** Yeni bağımlılık eklemeden önce ücretsiz olduğunu doğrula.
- AI çağrısı gerekmeyen yerde AI kullanma (chatbot durum mesajları, ATS puanı).
- Writer asla kullanıcının vermediği deneyim, okul veya beceri eklemez.
- Kişisel veri log'lara yazılmaz. `agent_runs`'a sadece anonim özet girer.
- Her fazın sonunda: testler çalıştırılır ve kısa rapor verilir (ne yapıldı, ne test edildi, ne eksik).
- AI ile üretilen her önemli kod parçası `AI_USAGE.md`'ye bir satırla not edilir. Hocanın kuralı: AI kullanımı belirtilmeli ve açıklanabilmeli.
- Tasarım işlerinde `.claude/skills/cvai-game-ui/SKILL.md` kurallarına uyulur.

---

## 9. Rapor (1500 kelime ±%10) ve sunum

**Raporu grup kendisi yazar.** Hocanın kuralı: rapor metni AI ile üretilmez, Turnitin'den geçer. Claude Code ve Claude, rapor için sadece **malzeme** hazırlar: grafikler, tablolar, ekran görüntüleri, sonuç sayıları ve kod parçaları.

| Bölüm (ağırlık) | Hedef kelime | İçerik | Kanıt (kelimeye sayılmaz) |
|---|---|---|---|
| Question Design (%20) | ~300 | Paydaşlar: ilk kez CV yapan öğrenci/yeni mezun, iş arayan, İK uzmanı, üniversite kariyer merkezi. Araştırma soruları (RQ1–RQ4). Rekabet avantajı | Paydaş tablosu, RQ tablosu |
| Program Design (%40) | ~600 | LangGraph grafı, master agent'ın alt görev belirlemesi, 8 ajan, 4 entegrasyon, 5 hafıza türü, öğrenme mekanizması, lab eşleşme tablosu, test yöntemi | Graf çizimi, mimari diyagram, kod parçaları, ekran görüntüleri, test tabloları |
| Story/Insights (%40) | ~550 | Bulgular (istatistiklerle), uzmanlaşma eğrisi, genelleme sonucu, **etik** (bias testi, uydurma yasağı, KVKK, hafıza şeffaflığı), **yayma planı** (kariyer merkezi atölyesi, uygulama içi rehber, İK için rapor), sınırlar ve gelecek iş | Grafikler, adalet testi tablosu |
| Ekler | — | Kod, AI_USAGE.md özeti, prompt'lar | — |

**Önerilen araştırma soruları:**
- RQ1: Deterministik ATS puanı insan değerlendirmesiyle ne kadar uyumlu? (Spearman)
- RQ2: Writer↔Critic iş birliği uydurma bilgiyi ne kadar azaltıyor?
- RQ3: Hafıza (uzun süreli + epizodik) ajanların performansını zamanla artırıyor mu? (Wilcoxon, uzmanlaşma eğrisi)
- RQ4: Sistem görülmemiş sektörlere genellenebiliyor mu, demografik özelliklere karşı adil mi?

**Sunum (gelecek hafta):** `docs/DEMO.md` içinde 5–7 dakikalık senaryo bulunur:
1. Landing
2. ATS simülasyonu
3. Başvuru sonucu
4. "Bu ilana göre CV'mi iyileştir" (Writer↔Critic canlı)
5. Tekrar gelen kullanıcı ve hafıza
6. panel'de graf izi ve istatistikler

Her grup üyesi grafın bir parçasını anlatabilecek durumda olmalı.

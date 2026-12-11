---
name: cvai-game-ui
description: CV.AI sitesinin oyun hissi veren pixel/retro tasarım dili, animasyon, geçiş, ses ve chatbot kuralları. crux-web içinde herhangi bir sayfa, bileşen, animasyon, ses efekti veya 3D sahne yazarken ya da değiştirirken kullan.
---

# CV.AI Oyun Arayüzü Tasarım Sistemi

Amaç: site bir **oyun ya da kısa film** gibi hissettirmeli, ama içerik her zaman okunaklı kalmalı.
Referans görsel: `design/refs/landing.png`. Yeni ekranlar bu görselin dilinden çıkmamalı.

## 1. Görsel dil

- **Açık sahneler** (landing, CV oluştur): beyaz/kırık beyaz zemin, ince 24px ızgara deseni (%4 opaklık), kalın siyah çerçeveler (3px), köşelerde pixel köşebent süsleri.
- **Karanlık sahneler** (ATS simülasyonu, ilan listesi, sonuç): `#0B0B12` zemin, mor neon vurgular, hafif CRT tarama çizgisi (%3, isteğe bağlı).
- Renk token'ları (`tailwind.config` içinde tanımla, koda hex gömme):
  - `ink` `#0E0E12` · `paper` `#FAFAF7` · `grid` `#0E0E120A`
  - `primary` `#7C3AED` · `primary-soft` `#EDE4FF` · `primary-deep` `#5B21B6`
  - Puan renkleri: `score-low` `#EF4444` → `score-mid` `#F59E0B` → `score-high` `#22C55E`
- Font:
  - Başlık, buton ve rozetlerde pixel font (`Pixelify Sans` veya `Silkscreen`). **Pixel font gövde metninde kullanılmaz.**
  - Gövde metninde `Space Mono` veya `IBM Plex Mono`, en az 15px.
- İkonlar pixel tarzında olur (8×8 / 16×16 ızgaraya oturan SVG). Karışık ikon setleri yasak.
- Maskot: logodaki kare yüzlü robot. Chatbot olarak da bu karakter kullanılır. Duyguları: normal, mutlu, düşünüyor, endişeli, göz kırpma. SVG + Motion ile animasyonlanır.

## 2. Butonlar (en önemli his)

- Pixel buton: 3px siyah çerçeve, altında 6px sert gölge (blur yok).
- **Hover:** −2px yukarı kalkar, gölge 8px olur, 120ms.
- **Basma (active):** +4px aşağı iner, gölge 2px olur, **80ms**, "click" sesi çalar. Bu "tok" his zorunlu.
- Bırakınca 140ms'de geri gelir, hafif aşma (spring, stiffness 500, damping 25).
- Birincil buton dolu mor, ikincil buton `primary-soft`. Tehlikeli eylem (sil) kırmızı çerçeveli ve onay ister.

## 3. Sahne geçişleri

Ana geçiş "kararma"dır:
1. Buton basılır (80ms) ve ses çalar.
2. Siyah overlay 0'dan 1'e çıkar, **600ms**, `easeInCubic`.
3. 150ms siyah ekranda bekler. Rota burada değişir, veri burada yüklenir.
4. Yeni sahne 400ms'de belirir, `easeOutCubic`. İçerik 60ms aralıklarla aşağıdan yukarı kayarak gelir.

Panel açma: sağdan kayma, 350ms, arkası %50 karartılır.
Silme: öğe küçülür, hafif döner ve pixel parçacıklara dağılır (≈500ms), ardından "puf" sesi.

## 4. Scroll sahneleri (landing)

- Lenis ile yumuşak kaydırma, GSAP ScrollTrigger ile pinned bölümler.
- Her bölüm tek fikir anlatır: "1. CV'ni oluştur → 2. İlanlarla eşleştir → 3. Sonucu gör", "Ajanlarımız", "Verin sende".
- "Ajanlarımız" bölümünde ajanlar pixel kartlar olarak sırayla yanar, aralarında veri akışı çizgileri görünür. Bu bölüm hocaya multi-agent yapıyı da gösterir.
- Kaydırma sahneleri sadece dekor değildir, her biri bir bilgi verir.

## 5. ATS halkası

- SVG çember, `stroke-dashoffset` ile 0'dan hedefe dolar. Süre 1200ms, `easeOutQuart`.
- Ortadaki sayı aynı sürede sayarak artar (tam sayı).
- Renk puana göre HSL ton açısı 0 → 130 arasında akar (kırmızı → sarı → yeşil). Dolarken renk de değişir.
- %80 ve üstünde dolum bitince kısa parıltı ve "ding" sesi.

## 6. İlan kartları (karanlık liste)

- Kartlar puana göre azalan sırayla **tek tek** gelir: 120ms aralık, aşağıdan +24px ve opaklık 0 → 1.
- Kart sadedir: şirket adı (küçük, soluk), pozisyon (büyük, pixel font), sağda ATS halkası. Başka veri yok.
- Hover: mor neon çerçeve parlar. Kartın üstüne yarı saydam katman gelir ve ortada iki buton belirir: **Başvur** / **Detaylı gör**.
- Klavye ile odaklanınca da hover ile aynı görünüm oluşur.

## 7. Chatbot

- Maskot köşeden zıplayarak girer (spring).
- Mesajlar tek tek gelir. Her mesajdan önce 600–1200ms "yazıyor…" üç noktası görünür, sonra metin karakter karakter yazılır (≈25ms/karakter). Tıklanınca kalan metin anında tamamlanır.
- **Chatbot açıkken arka plan kullanılamaz:** overlay + `inert` + odak tuzağı. Sadece chatbot butonları çalışır.
- Ekran okuyucular için mesajlar `aria-live="polite"`.
- Durum mesajları kural tabanlıdır (AI çağrısı yok). Her durum için birden fazla cümle tutulur ve rastgele seçilir.

## 8. Sürükle-bırak

- Bırakma alanı: kesikli pixel çerçeve ve hafif nefes alma animasyonu.
- Dosya alanın üstüne gelince çerçeve mor olur, alan %3 büyür ve "whoosh" sesi çalar.
- Bırakınca "tak" sesi, pixel parçacık patlaması ve alanın "tamamlandı ✓" durumuna kilitlenmesi.
- Yanlış dosya türünde kısa sallanma animasyonu, "bonk" sesi ve açıklayıcı metin.

## 9. Ses

- Tek bir `SoundManager` (howler.js). Sesler bir sprite dosyasında tutulur: click, hover, whoosh, drop, ding, puf, bonk, type.
- Kaynaklar: Kenney.nl (CC0) veya jsfxr. Lisanslar `public/sounds/LICENSES.md`'ye yazılır.
- Sesler ilk kullanıcı etkileşiminden sonra açılır. Varsayılan ses seviyesi düşüktür (0.4).
- Sağ altta her zaman bir ses aç/kapa butonu bulunur. Tercih `localStorage`'da tutulur (try/catch ile).
- Hover sesi çok kısa ve kısıktır. Aynı ses en fazla 80ms'de bir çalar.

## 10. 3D

- Sadece landing hero'da kullanılır: React Three Fiber ile voxel/pixel tarzında, fareyi hafifçe takip eden süzülen bir CV ve robot.
- `dynamic import` ile lazy-load edilir, `dpr` en fazla 1.5'tir.
- Mobilde, düşük performansta ve reduced-motion açıkken statik görsel gösterilir.
- Yetkinlik simülasyonu sahneleri 2D pixel sahnelerdir (daha hızlı yapılır, stile daha uygundur).

## 11. Erişilebilirlik ve performans

- `prefers-reduced-motion`: kararma yerine kısa fade, kartlar topluca gelir, halka anında dolar, 3D kapanır.
- Bütün etkileşimler klavyeyle yapılabilir, odak halkası görünür.
- Kontrast en az 4.5:1. Pixel font küçük boyutta kullanılmaz.
- Animasyonlar sadece `transform` ve `opacity` üzerinden yapılır. Layout tetikleyen animasyon yasak.

## 12. Yapma

- Klasik admin paneli görünümü (gri tablolar, yoğun veri ızgaraları) kullanma. Sonuç ekranları rozet, büyük sayı ve kısa cümlelerle anlatılır.
- Gradyan, cam efekti (glassmorphism) ve yumuşak gölge yığınları kullanma. Stil sert ve pixel kalır.
- Her şeyi aynı anda hareket ettirme. Her an tek bir odak noktası olur.
- Gerçek şirket adı veya logosu kullanma. Simülasyon ilanları kurgusaldır.

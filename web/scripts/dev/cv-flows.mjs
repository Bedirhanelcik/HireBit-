// Drives the three resume-writing modes against the running servers.
// Usage: node scripts/dev/cv-flows.mjs <resume.docx> <screenshot folder> [tailor|tell|first]
import { chromium } from "@playwright/test";

const [file, out, only] = process.argv.slice(2);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const errors = [];
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
const JOB = `Veri Analisti (Yarı zamanlı)
Mavisarmal Analitik, İzmir
Aranan: SQL, Python, Excel, veri görselleştirme. Tercihen Power BI ve istatistik bilgisi.
Görevler: satış verisini temizlemek, haftalık rapor hazırlamak, panoları güncellemek.
En az lisans öğrencisi olmak.`;

async function tailor() {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("http://localhost:3100/cv-olustur/ilana-gore", { waitUntil: "networkidle", timeout: 120000 });
  await page.getByLabel("İlan metni").fill(JOB);
  await page.getByRole("button", { name: "İlanı ekle" }).click();
  await page.getByText("Tamamlandı ✓").first().waitFor({ timeout: 120000 });
  await page.getByRole("tab", { name: "Dosya yükle" }).click();
  await page.locator('input[type="file"][accept=".pdf,.docx"]').setInputFiles(file);
  await page.getByRole("button", { name: "CV'yi ekle" }).click();
  await page.waitForTimeout(800);
  await shot(page, "cv-c-1-locked");
  await page.getByRole("button", { name: /en yüksek skoru/ }).click();
  await page.getByText("Neler değişti?").waitFor({ timeout: 300000 });
  await page.waitForTimeout(800);
  await shot(page, "cv-c-2-result");
  await page.getByRole("button", { name: "CV'mi kaydet" }).click();
  await page.getByText(/Kaydedildi!|kaydedilemedi|ulaşılamadı/i).waitFor({ timeout: 30000 });
  console.log("tailor save:", await page.getByRole("status").innerText());
}

async function tell() {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("http://localhost:3100/cv-olustur/anlat", { waitUntil: "networkidle", timeout: 120000 });
  await page.getByLabel("Ad soyad").fill("Ece Yıldız");
  await page.getByLabel("E-posta").fill("ece.yildiz@example.com");
  await page.getByLabel("Mesajın").fill("Ege Üniversitesi İstatistik 3. sınıftayım. Python ve SQL biliyorum. Kampüs anketinde 200 öğrenciden veri toplayıp Excel ile analiz ettim. Bilim kulübünde 3 etkinlik düzenledim.");
  await page.getByRole("button", { name: "Gönder" }).click();
  await page.getByText(/CV'ni güncelledim/).waitFor({ timeout: 300000 });
  await shot(page, "cv-b-1-first");
  await page.getByLabel("Mesajın").fill("Özeti daha profesyonel yap ve projelerimi öne çıkar.");
  await page.getByRole("button", { name: "Gönder" }).click();
  await page.getByText(/CV'ni güncelledim/).nth(1).waitFor({ timeout: 300000 });
  await shot(page, "cv-b-2-command");
}

async function first() {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("http://localhost:3100/cv-olustur/ilk-cv", { waitUntil: "networkidle", timeout: 120000 });
  await page.getByRole("button", { name: "BAŞLA" }).click();
  const facts = ["Dokuz Eylül Üniversitesi", "Bilgisayar Mühendisliği, 2. sınıf", "Oyun geliştirme ve web", null, "Unity ile 2D platform oyunu yaptım, 50 arkadaşım test etti.", "C#, Unity, HTML"];
  for (const answer of facts) {
    if (answer) {
      await page.getByLabel("Cevabın").fill(answer);
      await page.getByRole("button", { name: "Devam" }).click();
    } else await page.getByRole("button", { name: "Geç" }).click();
    await page.waitForTimeout(350);
  }
  await page.waitForTimeout(300);
  await shot(page, "cv-a-1-scene");
  for (let i = 0; i < 3; i++) {
    await page.locator("ul.grid button").first().click();
    await page.waitForTimeout(350);
  }
  // Follow-up questions from the agent, if any, until the confirm screen.
  for (let i = 0; i < 6; i++) {
    await Promise.race([
      page.getByText("Bunlar sende var mı?").waitFor({ timeout: 240000 }),
      page.getByLabel(/Cevabın|Kendi cevabın/).waitFor({ timeout: 240000 }),
    ]);
    if (await page.getByText("Bunlar sende var mı?").isVisible()) break;
    const options = page.locator("ul.grid button");
    if (await options.count()) await options.first().click();
    else {
      await page.getByLabel(/Cevabın/).fill("Takım arkadaşlarımla haftalık toplantı yaptık ve görevleri paylaştık.");
      await page.getByRole("button", { name: "Devam" }).click();
    }
    await page.waitForTimeout(500);
  }
  await shot(page, "cv-a-2-confirm");
  const yes = page.getByRole("button", { name: "Evet, bende var" });
  for (let i = 0; i < (await yes.count()); i++) await yes.nth(i).click();
  await page.getByRole("button", { name: "Devam" }).click();
  await page.getByLabel("Ad soyad").fill("Arda Demir");
  await page.getByLabel("E-posta").fill("arda.demir@example.com");
  await page.getByRole("button", { name: "CV'mi oluştur" }).click();
  await page.getByText("İlk CV'n hazır!").waitFor({ timeout: 300000 });
  await page.waitForTimeout(800);
  await shot(page, "cv-a-3-done");
}

for (const [name, flow] of Object.entries({ tailor, tell, first })) {
  if (only && only !== name) continue;
  try {
    await flow();
    console.log(name, "ok");
  } catch (e) {
    console.log(name, "FAILED", String(e).slice(0, 300));
  }
}
console.log("errors:", errors.slice(0, 6));
await browser.close();

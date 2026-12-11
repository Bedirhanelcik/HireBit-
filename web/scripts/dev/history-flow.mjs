// Saves a resume through the API with a fresh anonymous session, then opens
// it on CV'lerim and prints it. Usage: node scripts/dev/history-flow.mjs <out>
import { chromium } from "@playwright/test";

const [out] = process.argv.slice(2);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto("http://localhost:3100/", { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
const draft = {
  headline: { text: "Veri Analisti Adayı", source_ids: ["F1"] },
  summary: null,
  experience: [],
  education: [{ institution: "Ege Üniversitesi", degree: "Lisans", field_of_study: "İstatistik", start_date: "2023", end_date: null }],
  projects: [{ name: "Kampüs anketi", bullets: [{ text: "200 öğrenciden veri toplayıp Excel ile analiz etti.", source_ids: ["F2"] }] }],
  skills: [{ name: "Python" }, { name: "SQL" }],
  certifications: [],
  languages: [],
  changes: [],
};
const contact = { full_name: "Ece Yıldız", email: "ece@example.com", phone: null, location: null };
const saved = await page.evaluate(
  async ([draft, contact]) =>
    (await fetch("/api/cv/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ draft, contact, source: "created", title: "İlk CV'm" }) })).json(),
  [draft, contact],
);
console.log("save:", saved.ok, saved.message ?? "");
await page.goto("http://localhost:3100/cvlerim", { waitUntil: "networkidle" });
await page.screenshot({ path: `${out}/history-1.png`, fullPage: true });
await page.getByRole("button", { name: /CV'sini aç/ }).first().click();
await page.getByText("200 öğrenciden").waitFor({ timeout: 15000 });
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/history-2-open.png` });
await page.emulateMedia({ media: "print" });
await page.pdf({ path: `${out}/history.pdf`, format: "A4" });
console.log("errors:", errors);
await browser.close();

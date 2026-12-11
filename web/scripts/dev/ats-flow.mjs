// Drives the ATS simulation against the running dev server and real backend.
// Usage: node scripts/dev/ats-flow.mjs <resume file> <screenshot folder>
import { chromium } from "@playwright/test";

const [file, out] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });

await page.goto("http://localhost:3100/ats-simulasyonu", { waitUntil: "networkidle", timeout: 120000 });
await shot("ats-1-welcome");
await page.getByRole("button", { name: /yükleyeceğim|Yeni CV yükle/ }).first().click();
await page.locator('input[type="file"]').setInputFiles(file);
await page.waitForTimeout(800);
await shot("ats-2-upload");
await page.getByRole("button", { name: /mevcut ilanlarla eşleştir/ }).click();
await page.waitForTimeout(2500);
await shot("ats-3-chat-thinking");
await page.getByRole("button", { name: "İlanları gör" }).waitFor({ timeout: 240000 });
await shot("ats-4-chat-review");
await page.getByRole("button", { name: "İlanları gör" }).click();
await page.getByRole("button", { name: /Tamam, bakalım/ }).waitFor({ timeout: 30000 });
await shot("ats-5-list-chat");
await page.getByRole("button", { name: /Tamam, bakalım/ }).click();
await page.waitForTimeout(600);
const card = page.getByTestId("job-card").first();
await card.hover();
await page.waitForTimeout(400);
await shot("ats-6-list-hover");
await card.getByRole("button", { name: /ayrıntıları/ }).click();
await page.waitForTimeout(700);
await shot("ats-7-detail");
await page.getByRole("dialog", { name: "İlan ayrıntıları" }).getByRole("button", { name: "Başvur" }).click();
await page.waitForTimeout(500);
await shot("ats-8-confirm");
const confirm = page.getByRole("dialog", { name: "Başvuru onayı" });
if (await confirm.isVisible()) await confirm.getByRole("button", { name: /Başvur/ }).click();
await page.getByText("Eşleşen beceriler").waitFor({ timeout: 30000 });
await page.waitForTimeout(2000);
await shot("ats-9-result");
await page.getByText("Yorum yazılıyor…").waitFor({ state: "detached", timeout: 240000 }).catch(() => {});
await page.waitForTimeout(500);
await shot("ats-10-result-advice");
console.log("errors:", errors.slice(0, 8));
await browser.close();

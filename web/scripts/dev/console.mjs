import { chromium } from "@playwright/test";
const browser = await chromium.launch();
const page = await browser.newPage();
page.on("console", (m) => m.type() === "error" && console.log("ERR", m.text().slice(0, 400), m.args().length));
await page.goto("http://localhost:3100/ats-simulasyonu", { waitUntil: "networkidle" });
await page.getByRole("button", { name: /yükleyeceğim/ }).click();
await page.locator('input[type="file"]').setInputFiles({ name: "a.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
await page.waitForTimeout(1500);
await browser.close();

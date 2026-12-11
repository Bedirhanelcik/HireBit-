import { chromium } from "@playwright/test";
const [url, out, scroll = "0", w = "1440", h = "900"] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(url, { waitUntil: "networkidle", timeout: 120000 });
await page.waitForTimeout(1500);
if (+scroll) { await page.mouse.wheel(0, +scroll); await page.waitForTimeout(2500); }
await page.screenshot({ path: out });
console.log("errors:", errors.slice(0, 5));
await browser.close();

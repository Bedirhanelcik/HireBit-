// Landing screenshots in light and dark, plus a few film frames.
// Usage: node scripts/dev/landing-shots.mjs <out folder>
import { chromium } from "@playwright/test";
const [out] = process.argv.slice(2);
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(String(e)));
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto("http://localhost:3100/", { waitUntil: "networkidle", timeout: 120000 });
await p.waitForTimeout(3000);
await p.screenshot({ path: `${out}/l-hero.png` });
for (const id of ["nasil", "film", "ajanlar", "sablonlar", "sss"]) {
  await p.locator(`#${id}`).scrollIntoViewIfNeeded();
  await p.waitForTimeout(id === "film" ? 7000 : 1500);
  await p.screenshot({ path: `${out}/l-${id}.png` });
}
await p.locator("#film").scrollIntoViewIfNeeded();
for (const at of [6000, 6000, 6000, 6000]) {
  await p.waitForTimeout(at);
  await p.locator("#film").screenshot({ path: `${out}/l-film-${Date.now()}.png` });
}
await p.evaluate(() => window.scrollTo(0, 0));
await p.getByRole("button", { name: "Karanlık mod" }).click();
await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/l-dark.png` });
await p.locator("select:visible").first().selectOption("en");
await p.waitForTimeout(2500);
await p.screenshot({ path: `${out}/l-en.png` });
console.log(errs.slice(0, 8));
await b.close();

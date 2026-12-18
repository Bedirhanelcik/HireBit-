import { expect, test, type Page } from "@playwright/test";

import run from "../fixtures/ats-run.json";

const jobs = [...run.outputs.job_search.jobs].sort((a, b) => b.match.score - a.match.score);
const analysis = run.outputs.resume_analysis;
const resumeFile = {
  name: "deniz-cv.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from("%PDF-1.4 fixture"),
};

async function mockAgents(page: Page, options: { lowScore?: boolean } = {}) {
  const ranked = options.lowScore
    ? jobs.map((job) => ({ ...job, match: { ...job.match, score: 31 } }))
    : jobs;
  const calls: string[] = [];
  await page.route("**/api/ats/match", async (route) => {
    calls.push("match");
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fulfill({
      json: {
        ok: true,
        runId: "r1",
        threadId: "t1",
        fileName: resumeFile.name,
        analysis: { structured: analysis.structured, text: analysis.text, pageCount: 1, quality: 69 },
        jobs: ranked,
      },
    });
  });
  await page.route("**/api/ats/apply", async (route) => {
    calls.push("apply");
    const body = route.request().postDataJSON();
    await route.fulfill({
      json: {
        ok: true,
        id: "6b8a3a52-1f4e-4a0b-9a51-111111111111",
        applications: [
          {
            id: "6b8a3a52-1f4e-4a0b-9a51-111111111111",
            jobId: body.jobId,
            title: ranked[0].structured.title,
            company: ranked[0].company.name,
            score: body.score,
            createdAt: new Date().toISOString(),
            advisorComment: null,
            breakdown: { matched: body.matched, missing: body.missing, factors: body.factors },
          },
        ],
      },
    });
  });
  await page.route("**/api/ats/advice", async (route) => {
    calls.push("advice");
    await route.fulfill({
      json: { ok: true, advice: { summary: "Zorunlu becerilerin tam.", next_steps: ["REST API öğren."] } },
    });
  });
  return calls;
}

async function uploadAndMatch(page: Page) {
  await page.goto("/ats-simulasyonu");
  await page.getByRole("button", { name: /Var, yükleyeceğim|Yeni CV yükle/ }).first().click();
  const send = page.getByRole("button", { name: /mevcut ilanlarla eşleştir/ });
  await expect(send).toBeDisabled();
  await page.locator('input[type="file"]').setInputFiles(resumeFile);
  await expect(page.getByText("Tamamlandı")).toBeVisible();
  await send.click();
}

test("upload, rule-based review, ranked list, detail, apply and result", async ({ page }) => {
  const calls = await mockAgents(page);
  await uploadAndMatch(page);

  // The chatbot is modal: the page behind it cannot be used.
  const bot = page.getByRole("dialog", { name: "HireBit asistanı" });
  await expect(bot).toBeVisible();
  await expect(bot.getByText(/telefon numaranı/i)).toBeVisible({ timeout: 15_000 });
  await bot.getByRole("button", { name: "İlanları gör" }).click();

  // Cards come in by score, highest first.
  const cards = page.getByTestId("job-card");
  await expect(cards).toHaveCount(jobs.length);
  await expect(cards.first()).toContainText(jobs[0].structured.title);
  await expect(page.getByRole("img", { name: new RegExp(`100 üzerinden ${jobs[0].match.score}$`) }).first()).toBeVisible();

  await page.getByRole("dialog", { name: "HireBit asistanı" }).getByRole("button", { name: /Tamam/ }).click();
  await cards.first().getByRole("button", { name: /ayrıntıları/ }).click();
  const panel = page.getByRole("dialog", { name: "İlan ayrıntıları" });
  await expect(panel.getByText(jobs[0].company.description)).toBeVisible();
  await panel.getByRole("button", { name: "Başvur" }).click();

  // First application: asks for consent once.
  const confirm = page.getByRole("dialog", { name: "Başvuru onayı" });
  await expect(confirm.getByText(/Bilgilerim tekrar kullanmak için kaydedilsin/)).toBeVisible();
  await confirm.getByRole("button", { name: "Başvur" }).click();

  await expect(page.getByRole("heading", { name: jobs[0].structured.title, level: 1 })).toBeVisible();
  await expect(page.getByText("Zorunlu becerilerin tam.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Bu ilana göre CV'mi iyileştir/ })).toBeVisible();
  expect(calls).toEqual(["match", "apply", "advice"]);

  // A second application goes straight through: consent was already asked.
  // Back to the list: the chatbot does not interrupt a second time.
  await page.getByRole("button", { name: "Diğer ilanlar" }).click();
  await expect(page.getByRole("dialog", { name: "HireBit asistanı" })).toHaveCount(0);
  await cards.nth(1).hover();
  await cards.nth(1).getByRole("button", { name: /başvur$/ }).click();
  await expect(page.getByRole("heading", { name: jobs[1].structured.title, level: 1 })).toBeVisible();
});

test("a low score makes the Advisor ask first", async ({ page }) => {
  await mockAgents(page, { lowScore: true });
  await uploadAndMatch(page);
  await page.getByRole("dialog", { name: "HireBit asistanı" }).getByRole("button", { name: "İlanları gör" }).click();
  await page.getByRole("dialog", { name: "HireBit asistanı" }).getByRole("button", { name: /Tamam/ }).click();
  const card = page.getByTestId("job-card").first();
  await card.hover();
  await card.getByRole("button", { name: /başvur$/ }).click();
  const confirm = page.getByRole("dialog", { name: "Başvuru onayı" });
  await expect(confirm.getByText(/daha uygun adaylar olabilir/)).toBeVisible();
  await confirm.getByRole("button", { name: "Vazgeç" }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByTestId("job-card")).toHaveCount(jobs.length);
});

test("a wrong file type is refused with a reason", async ({ page }) => {
  await page.goto("/ats-simulasyonu");
  await page.getByRole("button", { name: /Var, yükleyeceğim|Yeni CV yükle/ }).first().click();
  await page.locator('input[type="file"]').setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await expect(page.getByRole("alert").first()).toContainText("PDF ya da DOCX");
  await expect(page.getByRole("button", { name: /mevcut ilanlarla eşleştir/ })).toBeDisabled();
});

test("the landing page opens both doors through the scene transition", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "CV OLUŞTUR" })).toBeVisible();
  await page.getByRole("link", { name: "BAŞLA" }).nth(1).click();
  await expect(page).toHaveURL(/ats-simulasyonu/);
  await expect(page.getByRole("heading", { name: "ATS SİMÜLASYONU" })).toBeVisible();
});

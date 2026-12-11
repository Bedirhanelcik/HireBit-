import { FACT_QUESTIONS, SCENARIOS } from "@/lib/cv/interview-script";
import type { WrittenResume } from "@/lib/cv/types";
import { expect, test, type Page } from "@playwright/test";

const written: WrittenResume = {
  contact: { full_name: "Deniz Kaya", email: "deniz@example.com", phone: null, location: null },
  resume: {
    headline: { text: "Backend Geliştirici", source_ids: ["F1"] },
    summary: null,
    experience: [
      {
        title: "Backend Geliştirici",
        company: "Northwind",
        start_date: "2021",
        end_date: "2024",
        bullets: [{ text: "Python ile sipariş servisini geliştirdi.", source_ids: ["F2"] }],
      },
    ],
    projects: [],
    education: [{ institution: "Örnek Üniversitesi", degree: "Lisans", field_of_study: "Bilgisayar", start_date: "2017", end_date: "2021" }],
    skills: [{ name: "Python" }, { name: "SQL" }],
    certifications: [],
    languages: [],
    changes: ["Python becerisi başa alındı."],
  },
  rounds: 1,
  removed: [{ path: "summary", text: "10 yıl liderlik", reason: "Kaynak yok", found_by: "code" }],
  missing_skills: ["Power BI"],
  quality_before: 60,
  quality_after: 72,
  match_before: 40,
  match_after: 55,
};

const job = {
  title: "Veri Analisti",
  company: "Mavisarmal",
  required_skills: ["SQL", "Python"],
  preferred_skills: ["Power BI"],
};

async function mockRun(page: Page) {
  await page.route("**/api/cv/run", async (route) => {
    const body = route.request().postData() ?? "";
    const mode = /name="mode"\r\n\r\n(\w+)/.exec(body)?.[1];
    const base = { ok: true, runId: "r1", threadId: "t1", steps: [], resume: null, job: null, interview: null, written: null };
    if (mode === "job") return route.fulfill({ json: { ...base, job } });
    if (mode === "interview")
      return route.fulfill({
        json: {
          ...base,
          interview: {
            complete: true,
            next_questions: [],
            proposed_competencies: [{ competency: "teamwork", evidence: "işi birlikte bölüştürürüm" }],
          },
        },
      });
    return route.fulfill({ json: { ...base, written } });
  });
}

test("İlana göre CV: posting and resume lock, then the result shows what the Critic removed", async ({ page }) => {
  await mockRun(page);
  await page.goto("/cv-olustur/ilana-gore");
  await page.getByLabel("İlan metni").fill("Veri analisti arıyoruz. SQL, Python ve Power BI bilen, raporlama yapacak biri.");
  await page.getByRole("button", { name: "İlanı ekle" }).click();
  await expect(page.getByText("Veri Analisti · Mavisarmal")).toBeVisible();
  await page.getByRole("tab", { name: "Yaz / yapıştır" }).click();
  await page.getByLabel("CV metni").fill("Deniz Kaya. Backend geliştirici. Python ve SQL ile sipariş servisi geliştirdim. Örnek Üniversitesi.");
  await page.getByRole("button", { name: "CV'yi ekle" }).click();
  await page.getByRole("button", { name: /en yüksek skoru/ }).click();
  await expect(page.getByText("Python becerisi başa alındı.")).toBeVisible();
  await expect(page.getByText("10 yıl liderlik")).toBeVisible();
  await expect(page.getByText("Power BI").last()).toBeVisible();
});

test("AI'ya anlat: a message becomes a resume preview", async ({ page }) => {
  await mockRun(page);
  await page.goto("/cv-olustur/anlat");
  await page.getByLabel("Mesajın").fill("Backend geliştiriciyim, Python biliyorum.");
  await page.getByRole("button", { name: "Gönder" }).click();
  await expect(page.getByText(/CV'ni güncelledim/)).toBeVisible();
  await expect(page.getByText("Python ile sipariş servisini geliştirdi.")).toBeVisible();
});

test("İlk CV: competencies need the user's yes before the resume", async ({ page }) => {
  await mockRun(page);
  await page.goto("/cv-olustur/ilk-cv");
  await expect(page.getByText("Bu psikolojik bir test değildir.").first()).toBeVisible();
  await page.getByRole("button", { name: "BAŞLA" }).click();
  // Wait for each card to settle: the old one fades out while the next comes in.
  for (const question of FACT_QUESTIONS) {
    await expect(page.getByRole("heading", { name: question.text })).toBeVisible();
    await page.getByRole("button", { name: "Geç" }).click();
  }
  for (const scenario of SCENARIOS) {
    await expect(page.getByRole("heading", { name: scenario.text })).toBeVisible();
    await page.getByRole("button", { name: scenario.options[0] }).click();
  }
  await expect(page.getByText("Bunlar sende var mı?")).toBeVisible();
  const next = page.getByRole("button", { name: "Devam" });
  await expect(next).toBeDisabled();
  await page.getByRole("button", { name: "Evet, bende var" }).click();
  await next.click();
  await page.getByRole("button", { name: "CV'mi oluştur" }).click();
  await expect(page.getByText("İlk CV'n hazır!")).toBeVisible();
});

test("CV oluştur: the three choices lead to their pages", async ({ page }) => {
  await page.goto("/cv-olustur");
  await expect(page.locator('a[href="/cv-olustur/ilk-cv"]')).toBeVisible();
  await expect(page.locator('a[href="/cv-olustur/anlat"]')).toBeVisible();
  await expect(page.locator('a[href="/cv-olustur/ilana-gore"]')).toBeVisible();
});

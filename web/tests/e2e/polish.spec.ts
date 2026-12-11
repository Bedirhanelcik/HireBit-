import { expect, test } from "@playwright/test";

test("landing: no 3D with reduced motion or on phones, the flat icon instead", async ({ page }) => {
  // playwright.config sets reducedMotion: "reduce" for every project.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "CV OLUŞTUR" })).toBeVisible();
  await expect(page.getByTestId("voxel-cv")).toHaveCount(0);
});

test("every main page fits the viewport width", async ({ page }) => {
  for (const path of ["/", "/cv-olustur", "/ats-simulasyonu", "/cvlerim", "/cv-olustur/ilana-gore", "/cv-olustur/anlat", "/cv-olustur/ilk-cv"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(1);
  }
});

test("CV'lerim: empty states for a new visitor", async ({ page }) => {
  await page.goto("/cvlerim");
  await expect(page.getByRole("heading", { name: "CV'lerim ve Başvurularım" })).toBeVisible();
  await expect(page.getByText("Henüz başvuru yok.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Hakkımda hatırlananlar" })).toBeVisible();
});

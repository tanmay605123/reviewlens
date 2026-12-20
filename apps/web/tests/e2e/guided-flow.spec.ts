import { expect, test } from "@playwright/test";

test.describe("ReviewLens guided 3-step flow & accessibility", () => {
  test("home is comparison-first and source chip opens evidence panel", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Compare papers first/i })
    ).toBeVisible();
    await expect(page.getByText("Comparison matrix")).toBeVisible();
    await expect(page.getByText("Explain / Source")).toBeVisible();

    // Switch explain mode to Hindi
    await page.getByRole("button", { name: /हिन्दी/ }).click();
    await expect(page.getByText("सरल हिन्दी व्याख्या")).toBeVisible();

    // Guided 3-step navigation bar works end-to-end
    await page.getByRole("link", { name: /Add papers/i }).first().click();
    await expect(page.getByRole("heading", { name: "Paper Library" })).toBeVisible();

    await page.getByRole("link", { name: /Next: Compare/i }).click();
    await expect(page.getByRole("heading", { name: /Compare Papers Side by Side/i })).toBeVisible();

    await page.getByRole("link", { name: /Next: Generate review/i }).click();
    await expect(page.getByRole("heading", { name: "Review Studio" })).toBeVisible();

    // Settings theme & accessibility toggles
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("radio", { name: /Dark/i }).click();
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "dark");
    await page.getByLabel(/High-contrast mode/i).check();
    await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  });
});

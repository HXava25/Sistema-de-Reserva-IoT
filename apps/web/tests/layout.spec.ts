import { test, expect } from "@playwright/test";
test("public schedule, privacy and responsive layout", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".week-day-column")).toHaveCount(5);
  await expect(page.locator(".week-slot")).toHaveCount(95);
  await expect(page.locator("main")).not.toContainText("Lucía");
  for (const width of [1440, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 950 });
    await page.screenshot({ path: "test-results/home-" + width + ".png" });
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.getByLabel("Modo claro").click();
  await page.getByLabel("Navegación").click();
  await page.getByRole("link", { name: "Calendario", exact: true }).click();
  await expect(page.locator(".week-day-column")).toHaveCount(5);
  await expect(page.locator(".week-axis span").first()).toHaveText("08:30");
  await expect(page.locator(".week-axis span").last()).toHaveText("18:00");
});

import { expect, test } from "@playwright/test";

test("read-only agent instructions page", async ({ page }) => {
  await page.goto("/instructions");
  await expect(
    page
      .getByText(/Agent Instructions|System Prompt|UnderCover Agent/i)
      .first(),
  ).toBeVisible();
  await expect(
    page.getByText(/decide travel insurance claims/i).first(),
  ).toBeVisible();
});

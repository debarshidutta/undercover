import { expect, test } from "@playwright/test";

test("queue page loads waiting claims", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByText(/UnderCover|Claims Queue|claims/i).first(),
  ).toBeVisible();
  await expect(page.locator("text=CLM-001")).toBeVisible();
  await expect(page.getByText(/waiting/i).first()).toBeVisible();
});

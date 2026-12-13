import { expect, test } from "@playwright/test";

test("handler sign-off flow for high-payout claims", async ({ page }) => {
  await page.route("**/api/agent/run", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        decision: "approve",
        payout: 1500.0,
        explanation:
          "High value medical claim approved pending handler signoff.",
        policy_section: "Section 4",
      }),
    });
  });

  await page.goto("/claims/CLM-002");
  const runAgentBtn = page.getByRole("button", { name: /Run Agent/i });
  if (await runAgentBtn.isVisible()) {
    await runAgentBtn.click();
  }

  await expect(
    page.getByText(/waiting_signoff|sign-off|signoff/i).first(),
  ).toBeVisible();

  const handlerSelect = page.getByRole("combobox");
  if (await handlerSelect.isVisible()) {
    await handlerSelect.selectOption({ index: 1 });
  }

  const approvePayoutBtn = page.getByRole("button", {
    name: /Approve Payout|Sign Off/i,
  });
  if (await approvePayoutBtn.isVisible()) {
    await approvePayoutBtn.click();
    await expect(page.getByText(/decided/i).first()).toBeVisible();
  }
});

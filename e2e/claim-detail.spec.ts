import { expect, test } from "@playwright/test";

test("claim detail view and run agent flow", async ({ page }) => {
  await page.route("**/api/agent/run", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        decision: "approve",
        payout: 500.0,
        explanation:
          "The claim is fully covered under Section 3 of the policy.",
        policy_section: "Section 3",
      }),
    });
  });

  await page.goto("/claims/CLM-001");
  await expect(page.getByText("CLM-001")).toBeVisible();

  const runAgentBtn = page.getByRole("button", { name: /Run Agent/i });
  await expect(runAgentBtn).toBeVisible();
  await runAgentBtn.click();

  await expect(page.getByText(/approve/i).first()).toBeVisible();
  await expect(page.getByText(/\$500\.00/).first()).toBeVisible();
  await expect(page.getByText(/Section 3/i).first()).toBeVisible();
  await expect(page.getByText(/activity/i).first()).toBeVisible();
});

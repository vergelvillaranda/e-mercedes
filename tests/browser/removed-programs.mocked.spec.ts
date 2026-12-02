import { expect, test } from "@playwright/test";

const removedRoutes = ["/job-seekers", "/job-referrals"] as const;

test("removed employment programs are not navigable or directly accessible", async ({ page }) => {
  for (const route of removedRoutes) {
    const response = await page.goto(route);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: /Job Seekers|Job Referrals/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Job Seekers|Job Referrals/ })).toHaveCount(0);
  }
});

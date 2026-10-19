import { test, expect } from "@playwright/test";
const origin = "http://127.0.0.1:4318";
test.beforeEach(async ({ context, request, page }) => {
  expect(await (await request.get("/__r03/health")).json()).toEqual({ r03SyntheticOnly: true, auth: "mocked", database: "memory", nextWireProtocol: false });
  await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto("/login"); await page.getByLabel("Email address", { exact: true }).fill("operator@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("Synthetic-only-password-123!"); await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(origin + "/dashboard");
});
test("all ten workspaces inherit Winery controls and the approved global palette without changing workflows", async ({ page }) => {
  for (const route of ["/programs/tupad", "/programs/spes", "/programs/livelihood", "/programs/ofw", "/programs/tesda", "/job-seekers", "/job-referrals", "/cdsp", "/gip", "/arta"]) {
    await page.goto(route); await expect(page.getByRole("table")).toBeVisible();
    await expect(page.getByRole("button", { name: /Add .*\(demo\)/ }).first()).toHaveCSS("background-color", "rgb(126, 33, 42)");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(247, 250, 250)");
  }
});
test("chart animation follows device preference, keeps data available and never adds persistence", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" }); await page.goto("/dashboard?mode=demonstration");
  const chart = page.getByRole("group", { name: "Illustrative program activity chart", exact: true });
  await expect(chart).toHaveAttribute("data-motion", "chart");
  await page.emulateMedia({ reducedMotion: "reduce" }); await expect(chart).toHaveAttribute("data-motion", "off");
  await expect(chart).toHaveCSS("animation-name", "none");
  await page.getByText("View illustrative activity data & source", { exact: true }).click();
  await expect(page.getByRole("table", { name: /Illustrative monthly allocation/ })).toBeVisible();
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

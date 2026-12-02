import { test as base, expect, type Page } from "@playwright/test";

const origin = "http://127.0.0.1:4318";
const test = base.extend<{ offlineDashboard: void }>({ offlineDashboard: [async ({ context, request }, use) => {
  expect(await (await request.get("/__r03/health")).json()).toEqual({ r03SyntheticOnly: true, auth: "mocked", database: "memory", nextWireProtocol: false });
  const external: string[] = [];
  await context.route("**/*", route => {
    if (new URL(route.request().url()).origin !== origin) { external.push("External request refused"); return route.abort(); }
    return route.continue();
  });
  await use(); expect(external).toEqual([]);
}, { auto: true }] });
async function login(page: Page, scenario: Record<string, unknown> = {}) {
  await page.goto("/login");
  if (Object.keys(scenario).length) await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: scenario });
  await page.getByLabel("Email address").fill("operator@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("Synthetic-only-password-123!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(origin + "/dashboard");
}
async function demo(page: Page, scenario: Record<string, unknown> = {}) {
  await login(page, scenario); await page.getByRole("link", { name: "Preview synthetic analytics" }).click();
  await expect(page).toHaveURL(origin + "/dashboard?mode=demonstration");
  await page.getByText("Source coverage & program directory", { exact: true }).click();
  await page.getByText("Calendar, LMI & program explorer", { exact: true }).click();
}
test("dashboard presents reporting period, all requested cards and explicit unavailable sources", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await login(page);
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(page.getByLabel("Reporting period")).toContainText("October 2026");
  await page.getByRole("region", { name: "Reporting period", exact: true }).locator("summary").click();
  for (const label of ["Working days", "Days elapsed", "Days remaining"]) await expect(page.getByLabel("Reporting period").locator("dt").filter({ hasText: label })).toBeVisible();
  await expect(page.getByLabel("Reporting period").getByText("Pending configuration", { exact: true })).toHaveCount(3);
  const cards = page.getByRole("region", { name: "Core program statistics" });
  await expect(cards.getByRole("heading", { level: 3 })).toHaveCount(6);
  await expect(cards.getByText("Data unavailable", { exact: true })).toHaveCount(6);
  await expect(page.getByRole("region", { name: "Special program statistics" }).getByRole("heading", { level: 3 })).toHaveCount(4);
  await expect(page.getByLabel("Dashboard data source notice")).toContainText("Live analytics not connected");
  expect(await page.locator("#r03-dashboard-snapshot").textContent()).not.toContain('"state":"available"');
  await expect(page.locator(".recharts-wrapper")).toHaveCount(0); expect(errors).toEqual([]);
});
test("synthetic preview is explicit opt-in, labeled and reversible", async ({ page }) => {
  await demo(page);
  await expect(page.getByLabel("Dashboard data source notice")).toContainText("Not government-office results");
  await expect(page.getByRole("heading", { name: "Recorded monthly activity" })).toBeVisible();
  await expect(page.locator('[data-chart-kind]')).toHaveCount(9);
  await page.getByText("View recorded monthly activity data", { exact: true }).click();
  await expect(page.getByRole("table", { name: /Recorded monthly activity · synthetic/ }).getByRole("row")).toHaveCount(3);
  await page.getByText("View authorized program comparison data", { exact: true }).click();
  await expect(page.getByRole("table", { name: /Authorized program comparison · synthetic/ }).getByRole("row")).toHaveCount(11);
  await expect(page.getByRole("list", { name: "Recent activity, newest first" }).getByRole("listitem")).toHaveCount(10);
  await page.getByRole("link", { name: "Return to office overview" }).click();
  await expect(page).toHaveURL(origin + "/dashboard"); await expect(page.locator(".recharts-wrapper")).toHaveCount(0);
});
test("unresolved metrics remain unavailable in synthetic mode instead of fabricated zeroes", async ({ page }) => {
  await demo(page);
  await page.getByText("Office KPI definitions & unavailable sources", { exact: true }).click();
  for (const name of ["Active Vacancies", "Local Registration Authentication", "Special Recruitment Authentication", "ARTA Compliance Percentage"]) {
    const card = page.getByRole("heading", { name, exact: true }).locator('xpath=ancestor::*[@data-slot="card"]');
    await expect(card.getByText("Data unavailable", { exact: true })).toBeVisible();
    await expect(card.getByText(/^(?:0|0%)$/)).toHaveCount(0);
  }
});
test("assigned VIEWER receives only authorized program aggregates, no activity payload", async ({ page }) => {
  await demo(page, { role: "VIEWER", assignedSpes: true });
  await page.getByText("Office KPI definitions & unavailable sources", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Scholarship/SPES", exact: true })).toBeVisible();
  for (const name of ["TUPAD Applicants (current month)", "Total Job Seekers", "Community Development Support"]) await expect(page.getByRole("heading", { name, exact: true })).toHaveCount(0);
  await page.getByText("View authorized program comparison data", { exact: true }).click();
  const table = page.getByRole("table", { name: /Authorized program comparison · synthetic/ }); await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText("SPES"); await expect(table).not.toContainText("TUPAD");
  await expect(page.getByRole("list", { name: "Recent activity, newest first" })).toHaveCount(0);
  const json = await page.locator("#r03-dashboard-snapshot").textContent();
  expect(json).not.toContain("demo-activity"); expect(json).not.toContain('"program":"TUPAD"');
});
test("unassigned STAFF receives no program charts or program metric payload", async ({ page }) => {
  await demo(page, { role: "STAFF" });
  await page.getByText("Office KPI definitions & unavailable sources", { exact: true }).click();
  await expect(page.locator(".recharts-wrapper")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Core program statistics" }).getByRole("heading", { level: 3 })).toHaveCount(1);
  expect(await page.locator("#r03-dashboard-snapshot").textContent()).not.toContain('"program":');
});
test("revoked SUPER_ADMIN program grants cannot be bypassed by demonstration mode", async ({ page }) => {
  await demo(page, { noArta: true });
  await page.getByText("Office KPI definitions & unavailable sources", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "ARTA Compliance Percentage" })).toHaveCount(0);
  expect(await page.locator("#r03-dashboard-snapshot").textContent()).not.toContain('"program":"ARTA"');
});
test("anonymous, disabled and dashboard-denied requests receive no snapshot", async ({ page }) => {
  await page.goto("/dashboard?mode=demonstration"); await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  await expect(page.locator("#r03-dashboard-snapshot")).toHaveCount(0);
  await login(page); await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { disabled: true } });
  await page.goto("/dashboard?mode=demonstration"); await expect(page).toHaveURL(/\/login\?next=%2Fdashboard&reason=access$/);
  await expect(page.locator("#r03-dashboard-snapshot")).toHaveCount(0);
});
test("LMI controls are disabled without an approved document and protected GET is fail-closed", async ({ page }) => {
  const anonymous = await page.request.get("/dashboard/lmi"); expect(anonymous.status()).toBe(401);
  await login(page);
  await expect(page.getByText(/LMI document unavailable\. An approved/)).toBeVisible();
  for (const name of ["Previous PDF page", "Next PDF page", "Print PDF", "Download PDF"]) await expect(page.getByRole("button", { name, exact: true })).toBeDisabled();
  const response = await page.request.get("/dashboard/lmi?url=https://untrusted.invalid/file.pdf");
  expect(response.status()).toBe(404); expect(response.headers()["cache-control"]).toBe("private, no-store");
  expect(await response.text()).not.toContain("untrusted");
  await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { role: "ENCODER" } });
  expect((await page.request.get("/dashboard/lmi")).status()).toBe(403);
  await page.goto("/dashboard"); await expect(page.getByText("LMI document access is restricted.", { exact: true })).toBeVisible();
});
test("calendar navigates months and returns to reporting month without writes", async ({ page }) => {
  await demo(page);
  const events = page.getByRole("list", { name: "Activities in displayed month" }); await expect(events.getByRole("listitem")).toHaveCount(5);
  await expect(page.getByRole("list", { name: "Activity type legend" }).getByRole("listitem")).toHaveCount(5);
  await page.getByRole("button", { name: "Go to the Next Month" }).click();
  await expect(page.getByText("November 2026", { exact: true })).toBeVisible();
  await expect(page.getByText("No demonstration activities for this selection.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reporting month", exact: true }).click();
  await expect(events.getByRole("listitem")).toHaveCount(5);
  for (const name of ["Delete event", "Create event", "Edit event"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
});
test("known zero, unknown and empty percentage denominator have different labels", async ({ page }) => {
  await login(page); await page.goto("/__r03/dashboard-components");
  await expect(page.getByRole("heading", { name: "Known synthetic zero" }).locator('xpath=ancestor::*[@data-slot="card"]').getByText("0", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Unknown value" }).locator('xpath=ancestor::*[@data-slot="card"]').getByText("Data unavailable", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Empty percentage denominator" }).locator('xpath=ancestor::*[@data-slot="card"]').getByText("No records", { exact: true })).toBeVisible();
});
test("calendar keyboard date selection filters activities and restores the day focus", async ({ page }) => {
  await demo(page);
  const day = page.getByRole("button", { name: /^Saturday, October 3rd, 2026/ });
  await day.focus(); await page.keyboard.press("Enter");
  const events = page.getByRole("list", { name: "Activities in displayed month" });
  await expect(events.getByRole("listitem")).toHaveCount(1); await expect(events).toContainText("Fictional employment fair");
  await expect(day).toBeFocused(); await page.keyboard.press("Enter");
  await expect(events.getByRole("listitem")).toHaveCount(5); await expect(day).toBeFocused();
});
for (const state of ["empty", "loading", "error"]) test(`charts expose accessible ${state} states without visual fabricated data`, async ({ page }) => {
  await login(page); await page.goto(`/__r03/dashboard-components?state=${state}`);
  await expect(page.locator(".recharts-wrapper")).toHaveCount(0);
  const title = state === "empty" ? "No records" : state === "loading" ? "Loading data…" : "Data could not be displayed";
  await expect(page.getByText(title, { exact: true })).toHaveCount(state === "empty" ? 3 : 2);
});
test("dashboard loading and error routes have no synthetic payload and allow safe retry", async ({ page }) => {
  await login(page); await page.goto("/dashboard?loading"); await expect(page.getByLabel("Loading dashboard")).toBeVisible();
  await expect(page.locator("#r03-dashboard-snapshot")).toHaveCount(0);
  await page.goto("/dashboard?error"); await expect(page.getByRole("alert")).toContainText("Dashboard unavailable");
  await expect(page.locator("#r03-dashboard-snapshot")).toHaveCount(0);
  await page.getByRole("button", { name: "Try again", exact: true }).click(); await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
});
for (const width of [375, 768, 1440]) test(`dashboard remains usable at ${width}px with keyboard controls`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await demo(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const summary = page.getByText("View recorded monthly activity data", { exact: true }); await summary.focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("table", { name: /Recorded monthly activity · synthetic/ })).toBeVisible();
  const next = page.getByRole("button", { name: "Go to the Next Month" }); await next.focus(); await page.keyboard.press("Enter");
  await expect(page.getByText("November 2026", { exact: true })).toBeVisible(); await expect(next).toBeFocused();
});
for (const state of ["empty", "loading", "error"]) test(`advanced chart ${state} state remains explicit without fabricated values`, async ({ page }) => {
  await login(page); await page.goto(`/__r03/dashboard-components?advanced=1&state=${state}`);
  await expect(page.locator('[data-chart-kind]')).toHaveCount(0);
  await expect(page.getByText(state === "empty" ? "No records" : state === "loading" ? "Loading data…" : "Data could not be displayed", { exact: true })).toBeVisible();
});
test("advanced dashboard exposes only active modules and retains dated charts", async ({ page }) => {
  await demo(page); await page.getByText("Filters & reporting period", { exact: true }).click();
  const modules = page.getByLabel("Module filter", { exact: true });
  await expect(modules.locator("option").filter({ hasText: /Job Seekers|Job Referrals/ })).toHaveCount(0);
  await modules.selectOption("LIVELIHOOD");
  await expect(page.getByRole("heading", { name: "Livelihood analytics", exact: true })).toBeVisible();
  await page.getByText("Additional Livelihood analytics", { exact: true }).click();
  const chart = page.locator('[data-chart-kind="area"] .recharts-surface'); await chart.focus(); await page.keyboard.press("ArrowRight"); await expect(chart).toBeFocused();
  await page.getByLabel("Module filter", { exact: true }).selectOption("SPES");
  await expect(page.getByRole("region", { name: "Program analytics detail" })).toContainText("No reliable reporting-date field");
  await page.emulateMedia({ reducedMotion: "reduce" }); await page.setViewportSize({ width: 375, height: 900 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

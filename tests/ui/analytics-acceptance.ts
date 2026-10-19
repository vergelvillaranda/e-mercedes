import assert from "node:assert/strict";
import { expect, type Page } from "@playwright/test";

/** Actual compiled Next presentation + GET transport; Auth remains mocked,
 * egress blocked, no database. Not a genuine hosted Supabase acceptance claim. */
export async function runAnalyticsAcceptance(page: Page, origin: string, scenario: (name: string, run: () => Promise<void>) => Promise<void>) {
  const visit = async () => { await page.goto(origin + "/dashboard-preview?mode=demonstration"); await page.getByText("Filters & reporting period", { exact: true }).click(); await page.getByText("Source coverage & program directory", { exact: true }).click(); await page.getByText("Calendar, LMI & program explorer", { exact: true }).click(); };
  await scenario("compiled analytics KPIs and cross-program units derive from the same fixed synthetic fixtures", async () => {
    await page.setViewportSize({ width: 1440, height: 1000 }); await visit();
    const summary = page.getByRole("region", { name: "Synthetic analytics summary" });
    await expect(summary.getByText("103", { exact: true })).toBeVisible(); await expect(summary.getByText("45", { exact: true })).toBeVisible();
    await expect(summary).toContainText("not unique people");
    await expect(page.getByRole("navigation", { name: "Authorized program navigation" }).getByRole("link")).toHaveCount(10);
    await expect(page.getByLabel("Usable-date coverage:", { exact: false })).toHaveAttribute("value", "45");
  });
  await scenario("compiled module explorer provides all ten canonical programs without rendering every chart at once", async () => {
    for (const [key, label] of [["TUPAD", "TUPAD"], ["SPES", "SPES"], ["LIVELIHOOD", "Livelihood"], ["OFW", "OFW Assistance"], ["TESDA", "TESDA Training"], ["JOB_SEEKERS", "Job Seekers"], ["JOB_REFERRALS", "Job Referrals"], ["CDSP", "CDSP"], ["GIP", "GIP"], ["ARTA", "ARTA Compliance"]]) {
      await page.getByLabel("Explore a program", { exact: true }).selectOption(key);
      const section = page.getByRole("region", { name: "Program analytics detail" });
      await expect(section.getByRole("heading", { name: label + " analytics", exact: true })).toBeVisible();
      await expect(section.getByRole("heading", { name: "Recorded status distribution", exact: true })).toBeVisible();
      await expect(section).toContainText("Source:");
    }
  });
  await scenario("compiled module filter replaces charts and maintains canonical authorized navigation", async () => {
    await page.getByLabel("Module filter", { exact: true }).selectOption("SPES");
    await expect(page.getByRole("heading", { name: "SPES analytics", exact: true })).toBeVisible();
    const links = page.getByRole("navigation", { name: "Authorized program navigation" }).getByRole("link");
    await expect(links).toHaveCount(1); await expect(links).toHaveAttribute("href", "/programs/spes");
    await expect(page.getByRole("region", { name: "Program analytics detail" })).toContainText("No reliable reporting-date field");
    await expect(page.locator('[data-chart-kind="multi-area"]')).toHaveCount(1);
    await expect(page.getByRole("group", { name: "Illustrative program activity chart", exact: true })).toHaveAccessibleDescription("Fictional monthly allocation · not recorded dates");
  });
  await scenario("compiled exact recorded money table excludes missing amounts and never presents disbursement totals", async () => {
    await page.getByLabel("Module filter", { exact: true }).selectOption("LIVELIHOOD");
    await page.getByText("Additional Livelihood analytics", { exact: true }).click();
    const table = page.getByRole("table", { name: /Recorded assistance amount · synthetic/ });
    await expect(table).toBeVisible(); await expect(table).toContainText("PHP");
    await expect(page.getByRole("region", { name: "Program analytics detail" })).toContainText("Not verified payments");
    await expect(table).not.toContainText("Demonstration Applicant");
  });
  await scenario("compiled reporting-period GET applies source-date filtering and distinguishes missing temporal sources", async () => {
    await page.getByLabel("Analytics reporting period", { exact: true }).selectOption("2026-01");
    await page.getByRole("button", { name: "Apply period", exact: true }).click();
    await page.waitForURL(url => url.searchParams.get("period") === "2026-01");
    await expect(page.getByLabel("Analytics reporting period", { exact: true })).toHaveValue("2026-01");
    await page.getByText("Filters & reporting period", { exact: true }).click();
    await expect(page.getByRole("region", { name: "Synthetic analytics summary" }).getByText("39", { exact: true }).first()).toBeVisible();
    await page.getByText("Calendar, LMI & program explorer", { exact: true }).click();
    await page.getByLabel("Module filter", { exact: true }).selectOption("SPES");
    const section = page.getByRole("region", { name: "Program analytics detail" });
    await expect(section).toContainText("Selected period unavailable"); await expect(section.locator('[data-chart-kind]')).toHaveCount(0);
  });
  await scenario("compiled authorization projection contains only assigned module aggregate metadata before hydration", async () => {
    const response = await page.request.get(origin + "/dashboard-preview?mode=demonstration&scope=tupad"), html = await response.text();
    assert.doesNotMatch(html, /Fictional School|Fictional Employer|Fictional Course|Recorded budget|monthlyAllowance|sourceFile|DEMO-CONTACT|00000000-/);
    await page.goto(origin + "/dashboard-preview?mode=demonstration&scope=tupad");
    await page.getByText("Source coverage & program directory", { exact: true }).click();
    await expect(page.getByLabel("Module filter", { exact: true }).getByRole("option")).toHaveCount(2);
    await expect(page.getByRole("navigation", { name: "Authorized program navigation" }).getByRole("link")).toHaveCount(1);
  });
  await scenario("compiled chart keyboard interaction and data-table alternative preserve focus", async () => {
    await visit(); await page.getByLabel("Module filter", { exact: true }).selectOption("JOB_SEEKERS");
    await page.getByText("Additional Job Seekers analytics", { exact: true }).click();
    const chart = page.locator('[data-chart-kind="line"] .recharts-surface'); await chart.focus(); await page.keyboard.press("ArrowRight");
    await expect(chart).toBeFocused();
    const summary = page.getByText("View date registered trend data", { exact: true }); await summary.focus(); await page.keyboard.press("Enter");
    const table = page.getByRole("table", { name: /Date Registered trend · synthetic/ });
    await expect(table).toBeVisible(); await expect(table).toContainText("2026-01"); await expect(summary).toBeFocused();
  });
  await scenario("compiled reduced-motion charts remain readable and bounded at mobile, tablet and desktop widths", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 }); await visit();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByText("Additional TUPAD analytics", { exact: true }).click();
      for (const chart of await page.locator('[data-chart-kind]').all()) {
        await expect(chart).toBeVisible(); assert.ok(await chart.evaluate(element => { const rect = element.getBoundingClientRect(); return rect.height >= 176 && rect.height <= (element.classList.contains("dashboard-main-chart") ? 224 : 200) && rect.width > 0; }));
      }
      await expect(page.getByLabel("Module filter", { exact: true })).toBeVisible();
    }
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });
}

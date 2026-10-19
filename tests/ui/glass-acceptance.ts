import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

const widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
export async function runGlassAcceptance(page: Page, origin: string, scenario: (name: string, run: () => Promise<void>) => Promise<void>) {
  mkdirSync(".r03-artifacts/glass-review", { recursive: true });
  for (const width of widths) await scenario(`compiled major route presentations fit ${width}px with static reduced-motion rendering`, async () => {
    await page.emulateMedia({ reducedMotion: "reduce" }); await page.setViewportSize({ width, height: 900 });
    for (const route of ["/ui-preview", "/ui-preview?login=1", "/dashboard-preview?mode=demonstration", "/calendar-preview", "/search-preview", "/reports-preview", "/profile-preview", "/settings-preview", "/users-preview"]) {
      let checkpoint = "navigation";
      try {
      await page.goto(origin + route); await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      checkpoint = "page bounds";
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), { message: route + " page bounds" }).toBe(true);
      checkpoint = "control bounds";
      for (const control of await page.locator('input:not([type=hidden]), select').all()) if (await control.isVisible()) {
        assert.ok(await control.evaluate(el => { const rect = el.getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth + 1; }), route + " control bounds");
      }
      if ([320, 768, 1440].includes(width) && ["/ui-preview", "/ui-preview?login=1", "/dashboard-preview?mode=demonstration"].includes(route)) {
        const name = route.includes("dashboard-preview") ? "dashboard" : route.includes("login=1") ? "login" : "shell";
        await page.screenshot({ path: `.r03-artifacts/glass-review/${name}-${width}.png`, fullPage: true });
        await page.screenshot({ path: `.r03-artifacts/glass-review/${name}-viewport-${width}.png` });
      }
      } catch (error) { process.stdout.write(JSON.stringify({ responsiveFailure: { width, route, checkpoint } }) + "\n"); throw error; }
    }
  });
  await scenario("compiled compact dashboard has smaller KPIs/banner/charts and discloses optional panels without deleting data", async () => {
    await page.setViewportSize({ width: 1440, height: 1000 }); await page.goto(origin + "/dashboard-preview?mode=demonstration");
    const kpiHeights = await page.locator(".dashboard-kpi").evaluateAll(elements => elements.map(el => Math.round(el.getBoundingClientRect().height)));
    for (const height of kpiHeights) assert.ok(height <= 125);
    const bannerHeight = (await page.getByRole("region", { name: "Reporting period" }).boundingBox())!.height;
    const chartHeight = (await page.getByRole("group", { name: "Illustrative program activity chart", exact: true }).boundingBox())!.height;
    assert.ok(bannerHeight <= 130); assert.ok(chartHeight === 224);
    process.stdout.write(JSON.stringify({ compactDashboard: { kpiHeights, bannerHeight, chartHeight } }) + "\n");
    await page.getByText("Calendar, LMI & program explorer", { exact: true }).click();
    const extra = page.getByText("Additional TUPAD analytics", { exact: true }); await expect(extra).toBeVisible();
    await expect(page.getByRole("heading", { name: "Days worked breakdown", exact: true })).not.toBeVisible(); await extra.click();
    await expect(page.getByRole("heading", { name: "Days worked breakdown", exact: true })).toBeVisible();
    const registrations = page.getByRole("heading", { name: "Job Seeker Registrations", exact: true }), activity = page.getByRole("heading", { name: "Recent Activity", exact: true });
    assert.ok(Math.abs((await registrations.boundingBox())!.y - (await activity.boundingBox())!.y) < 2);
    await expect(page.getByRole("region", { name: "Calendar activity preview" })).toHaveCSS("max-height", "160px");
  });
  await scenario("compiled mobile drawer traps focus, locks background scroll, closes after navigation and restores focus on Escape", async () => {
    await page.setViewportSize({ width: 320, height: 700 }); await page.goto(origin + "/ui-preview");
    const trigger = page.getByRole("button", { name: "Open navigation", exact: true }); assert.ok((await trigger.boundingBox())!.width >= 44);
    await trigger.click(); const drawer = page.getByRole("dialog", { name: "Workspace navigation", exact: true }); await expect(drawer).toBeVisible();
    assert.ok(await page.evaluate(() => [getComputedStyle(document.body).overflow, getComputedStyle(document.documentElement).overflow].some(value => value === "hidden" || value === "clip")));
    for (let i = 0; i < 12; i++) { await page.keyboard.press("Tab"); assert.ok(await drawer.evaluate(el => el.contains(document.activeElement))); }
    await page.keyboard.press("Escape"); await expect(drawer).toHaveCount(0); await expect(trigger).toBeFocused();
    await trigger.click(); await drawer.getByRole("link", { name: "Dashboard", exact: true }).click(); await page.waitForURL(origin + "/dashboard");
    await expect(page.getByRole("dialog", { name: "Workspace navigation" })).toHaveCount(0);
    await page.getByRole("button", { name: "Open navigation", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");
  });
  await scenario("compiled short viewport forms keep inputs, actions, validation and record details reachable", async () => {
    await page.setViewportSize({ width: 320, height: 420 }); await page.goto(origin + "/ui-preview");
    const add = page.getByRole("button", { name: "Add SPES application (demo)", exact: true }); await add.click();
    const dialog = page.getByRole("dialog"); await expect(dialog).toHaveCSS("background-color", "rgb(255, 255, 255)"); await expect(dialog).toHaveCSS("backdrop-filter", "none");
    assert.ok((await dialog.boundingBox())!.height <= 420 - 24);
    const save = dialog.getByRole("button", { name: "Save record", exact: true }); await save.scrollIntoViewIfNeeded(); await expect(save).toBeInViewport(); await save.click();
    await expect(dialog.getByLabel(/Student Name/)).toBeFocused(); await dialog.getByRole("button", { name: "Cancel", exact: true }).click(); await expect(add).toBeFocused();
    const record = page.getByRole("button", { name: /^View SPES details for Demonstration Student 01/ }); await record.click();
    await expect(dialog.getByRole("heading", { name: "SPES record · Demonstration Student 01", exact: true })).toBeFocused();
    const back = dialog.getByRole("button", { name: "Back to records", exact: true }); await back.scrollIntoViewIfNeeded(); await expect(back).toBeInViewport(); await back.click(); await expect(record).toBeFocused();
  });
  await scenario("compiled glass is small-surface only and high-contrast mode removes transparency and gradients", async () => {
    await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(origin + "/ui-preview");
    const topbar = page.locator(".workspace-topbar"); await expect(topbar).toHaveCSS("backdrop-filter", "blur(16px)");
    const table = page.getByRole("region", { name: /table; scroll horizontally/ }).locator(".."); await expect(table).toHaveCSS("background-color", "rgb(255, 255, 255)"); await expect(table).toHaveCSS("backdrop-filter", "none");
    await page.emulateMedia({ contrast: "more" }); await expect(topbar).toHaveCSS("backdrop-filter", "none"); await expect(topbar).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(page.locator(".app-atmosphere")).toHaveCSS("background-image", "none");
    await page.emulateMedia({ contrast: "no-preference", forcedColors: "active" }); await expect(topbar).toHaveCSS("backdrop-filter", "none");
    await page.emulateMedia({ forcedColors: "none", reducedMotion: "no-preference" });
  });
}

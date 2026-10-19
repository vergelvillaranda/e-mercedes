import assert from "node:assert/strict";
import { expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

export async function runThemeAcceptance(page: Page, origin: string, scenario: (name: string, run: () => Promise<void>) => Promise<void>) {
  await scenario("compiled approved palette covers actual sidebar, primary/secondary controls and visible focus", async () => {
    await page.emulateMedia({ reducedMotion: "no-preference", colorScheme: "light" });
    await page.goto(origin + "/theme-preview");
    await expect(page.getByRole("region", { name: "Navigation theme sample" })).toHaveCSS("background-color", "rgb(126, 33, 42)");
    await expect(page.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: "Dashboard", exact: true })).toHaveCSS("background-color", "rgba(255, 255, 255, 0.15)");
    await expect(page.getByRole("link", { name: "Dashboard", exact: true })).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(page.getByRole("button", { name: "Primary action sample", exact: true })).toHaveCSS("background-color", "rgb(126, 33, 42)");
    await expect(page.getByRole("button", { name: "Secondary action sample", exact: true })).toHaveCSS("background-color", "rgb(191, 217, 220)");
    await expect(page.getByRole("button", { name: "Disabled action sample", exact: true })).toBeDisabled();
    const input = page.getByLabel("Focus sample", { exact: true }); await input.focus(); await expect(input).toBeFocused();
    await expect(input).toHaveCSS("outline-color", "rgb(126, 33, 42)");
    await expect(page.getByText("Synthetic success feedback", { exact: true })).toHaveCSS("color", "rgb(22, 99, 68)");
    await expect(page.getByText("Synthetic error feedback", { exact: true })).toHaveCSS("color", "rgb(180, 35, 24)");
    assert.equal(await page.locator("html").evaluate(element => getComputedStyle(element).backgroundColor), "rgb(247, 250, 250)");
  });
  await scenario("compiled chart reveal is finite and does not restart during unrelated program-explorer renders", async () => {
    await page.goto(origin + "/dashboard-preview?mode=demonstration");
    const frame = page.getByRole("group", { name: "Illustrative program activity chart", exact: true });
    await expect(frame).toHaveAttribute("data-motion", "chart"); await expect(frame).toHaveCSS("animation-name", "none");
    const handle = await frame.elementHandle();
    await expect.poll(() => frame.evaluate(element => element.getAnimations().filter(animation => animation.playState === "running").length)).toBe(0);
    const before = await frame.getAttribute("style");
    await page.getByText("Calendar, LMI & program explorer", { exact: true }).click(); await page.getByLabel("Explore a program", { exact: true }).selectOption("SPES");
    await expect(page.getByRole("heading", { name: "SPES analytics", exact: true })).toBeVisible();
    assert.equal(await handle!.evaluate(element => element.isConnected), true);
    assert.equal(await frame.getAttribute("style"), before);
    assert.equal(await frame.evaluate(element => element.getAnimations().filter(animation => animation.playState === "running").length), 0);
    await page.emulateMedia({ reducedMotion: "reduce" }); await expect(frame).toHaveAttribute("data-motion", "off");
    await expect(frame).toHaveCSS("transform", "none");
    await page.emulateMedia({ reducedMotion: "no-preference" }); await expect(frame).toHaveAttribute("data-motion", "chart");
    await expect(page.getByText("Office KPI definitions & unavailable sources", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Core program statistics" })).not.toBeVisible();
    await page.getByText("Office KPI definitions & unavailable sources", { exact: true }).click();
    await expect(page.getByRole("region", { name: "Core program statistics" })).toBeVisible();
  });
  await scenario("compiled device reduced motion immediately disables card/chart/popover motion without removing information", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" }); await page.goto(origin + "/dashboard-preview?mode=demonstration");
    for (const element of await page.locator(".motion-surface").all()) await expect(element).toHaveAttribute("data-motion", "off");
    for (const element of await page.locator(".chart-reveal, .dashboard-kpi, .dashboard-panel").all()) await expect(element).toHaveCSS("animation-name", "none");
    await expect(page.getByRole("group", { name: "Illustrative program activity chart", exact: true })).toBeVisible();
    await page.goto(origin + "/ui-preview"); await page.getByRole("button", { name: /^Notifications, / }).click();
    await expect(page.locator('[data-slot="popover-content"]')).toHaveCSS("animation-name", "none");
    await page.keyboard.press("Escape"); await expect(page.getByRole("button", { name: /^Notifications, / })).toBeFocused();
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });
  await scenario("compiled palette remains responsive across shell, branded login and analytics at three widths", async () => {
    mkdirSync(".r03-artifacts/theme-review", { recursive: true });
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const route of ["/ui-preview", "/ui-preview?login=1", "/dashboard-preview?mode=demonstration"]) {
        await page.goto(origin + route);
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await expect(page.locator("body")).toHaveCSS("background-color", "rgb(247, 250, 250)");
        if (route.includes("login=1")) {
          await expect(page.getByRole("complementary", { name: "PESO office identity" })).toHaveCSS("background-image", /linear-gradient/);
          await expect(page.getByRole("img", { name: "PESO — Public Employment Service Office" })).toBeVisible();
        }
        // Explicit synthetic-only visual evidence; no real accounts, records,
        // cookies, credentials, provider requests or saved browser state.
        const name = route.includes("dashboard-preview") ? "dashboard" : route.includes("login=1") ? "login" : "shell";
        await page.screenshot({ path: `.r03-artifacts/theme-review/${name}-${width}.png` });
      }
    }
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });
}

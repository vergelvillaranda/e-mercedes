import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

/** Screenshots of actual compiled components, not the supplied design image.
 * Auth is mocked, all data fictional, server/browser egress blocked by harness. */
export async function runReferenceAcceptance(page: Page, origin: string, scenario: (name: string, run: () => Promise<void>) => Promise<void>) {
  const destination = ".r03-artifacts/correction-review";
  mkdirSync(destination, { recursive: true });
  const capture = async (name: string, target = page) => {
    await target.evaluate(() => document.fonts.ready);
    await target.mouse.move(0, 0);
    await target.screenshot({ path: `${destination}/${name}.png`, animations: "disabled" });
    await target.screenshot({ path: `${destination}/${name}-full.png`, fullPage: true, animations: "disabled" });
  };
  await scenario("reference dashboard has a wider activity chart, adjacent complete program donut and aligned secondary row", async () => {
    await page.emulateMedia({ reducedMotion: "reduce", contrast: "no-preference", forcedColors: "none" });
    await page.setViewportSize({ width: 1440, height: 1100 }); await page.goto(origin + "/dashboard?mode=demonstration");
    const overview = page.locator(".dashboard-overview-grid"), cards = overview.locator('[data-slot="card"]');
    const trend = (await cards.nth(0).boundingBox())!, donut = (await cards.nth(1).boundingBox())!;
    assert.ok(trend.width > donut.width * 1.4 && Math.abs(trend.y - donut.y) < 2 && trend.x < donut.x);
    await expect(overview.locator('[data-chart-kind="multi-area"]')).toHaveCount(1);
    assert.ok(trend.y < 400, "Primary charts should be near the top, not behind several explanatory blocks");
    await expect(overview.locator(".recharts-area")).toHaveCount(4);
    const sampleCounts = await overview.getByRole("list", { name: "Authorized program comparison legend" }).getByRole("listitem").allTextContents();
    assert.ok(new Set(sampleCounts.map(text => text.match(/\d+$/)?.[0])).size >= 8);
    await expect(overview.locator('[data-chart-kind="donut"]')).toHaveCount(1);
    await expect(overview.getByRole("list", { name: "Authorized program comparison legend" }).getByRole("listitem")).toHaveCount(10);
    await expect(overview.locator(".donut-total strong")).toHaveText("103");
    const glass = await cards.first().evaluate(node => ({ fill: getComputedStyle(node).backgroundColor, blur: getComputedStyle(node).backdropFilter }));
    assert.match(glass.fill, /0\.52\)/); assert.equal(glass.blur, "blur(16px)");
    const row = page.locator(".dashboard-secondary-grid"); await expect(row.locator('[data-slot="card"]')).toHaveCount(3);
    const tops = await row.locator('[data-slot="card"]').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
    assert.ok(Math.max(...tops) - Math.min(...tops) < 2);
    await capture("dashboard-synthetic-analytics-desktop");
  });
  await scenario("reference desktop overview keeps undefined office values unavailable rather than copying mockup totals", async () => {
    await page.goto(origin + "/dashboard");
    await expect(page.getByRole("region", { name: "Core program statistics" }).getByText("Data unavailable", { exact: true })).toHaveCount(6);
    await expect(page.locator('[data-chart-kind]')).toHaveCount(0);
    await capture("desktop-dashboard");
  });
  await scenario("reference mobile dashboard retains visible frosting and a two-column compact KPI grid without overflow", async () => {
    await page.setViewportSize({ width: 390, height: 1000 }); await page.goto(origin + "/dashboard?mode=demonstration");
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const kpis = await page.locator(".dashboard-kpi").evaluateAll(nodes => nodes.map(node => ({ x: node.getBoundingClientRect().x, y: node.getBoundingClientRect().y })));
    assert.equal(kpis[0].y, kpis[1].y); assert.ok(kpis[1].x > kpis[0].x);
    await expect(page.locator(".dashboard-kpi").first()).toHaveCSS("backdrop-filter", "blur(16px)");
    await capture("mobile-dashboard");
  });
  await scenario("reference coarse-pointer mobile frosting is bounded and preserves drawer focus behavior", async () => {
    const mobile = await page.context().browser()!.newContext({ viewport: { width: 390, height: 1000 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block" });
    const refused: string[] = [], errors: string[] = [];
    await mobile.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : (refused.push("external request refused"), route.abort()));
    try {
      const touch = await mobile.newPage(); touch.on("pageerror", () => errors.push("runtime error"));
      await touch.goto(origin + "/dashboard?mode=demonstration");
      assert.ok(await touch.evaluate(() => matchMedia("(pointer: coarse)").matches));
      await expect(touch.locator(".dashboard-kpi").first()).toHaveCSS("backdrop-filter", "blur(8px)");
      await expect.poll(() => touch.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const chart = touch.getByRole("group", { name: "Illustrative program activity chart", exact: true });
      assert.ok((await chart.boundingBox())!.y < 650, "Mobile charts must precede secondary details");
      await capture("mobile-dashboard", touch);
      await touch.getByRole("button", { name: "Open navigation", exact: true }).click();
      const dialog = touch.getByRole("dialog", { name: "Workspace navigation" });
      await expect(dialog.locator(".sidebar-surface")).toHaveCSS("background-image", /linear-gradient/);
      await touch.keyboard.press("Escape"); await expect(touch.getByRole("button", { name: "Open navigation", exact: true })).toBeFocused();
      for (const size of [{ width: 390, height: 600 }, { width: 320, height: 420 }]) {
        await touch.setViewportSize(size);
        const bell = touch.getByRole("button", { name: /^Notifications, / }); await bell.click();
        const popup = touch.locator('[data-slot="popover-content"]');
        await expect(popup.getByRole("heading", { name: "Notifications", exact: true })).toBeFocused();
        const box = (await popup.boundingBox())!;
        assert.ok(box.x >= 10 && box.x + box.width <= size.width - 10 && box.y >= 0 && box.y + box.height <= size.height);
        const last = popup.getByRole("link").last(); await last.focus();
        await expect(last).toBeInViewport();
        assert.ok(await last.evaluate(node => { const item = node.getBoundingClientRect(), panel = node.closest('[data-slot="popover-content"]')!.getBoundingClientRect(); return item.bottom <= panel.bottom && item.top >= panel.top; }));
        if (size.width === 390) { await popup.getByRole("region", { name: "Demonstration notification list" }).evaluate(node => { node.scrollTop = 0; }); await popup.getByRole("heading", { name: "Notifications", exact: true }).focus(); await capture("notifications-mobile", touch); }
        await touch.keyboard.press("Escape"); await expect(bell).toBeFocused();
      }
      assert.deepEqual(errors, []); assert.deepEqual(refused, []);
    } finally { await mobile.close(); }
  });
  await scenario("reference login panel uses frosting without changing authentication fields or submitting credentials", async () => {
    await page.setViewportSize({ width: 1440, height: 1000 }); await page.goto(origin + "/ui-preview?login=1");
    await expect(page.locator(".login-panel")).toHaveCSS("backdrop-filter", "blur(16px)");
    await expect(page.getByLabel("Email address", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
    await capture("login-desktop");
  });
  await scenario("reference records remain opaque and notification glass preserves local read controls", async () => {
    await page.goto(origin + "/ui-preview");
    const table = page.getByRole("region", { name: /table; scroll horizontally/ }).locator("..");
    await expect(table).toHaveCSS("background-color", "rgb(255, 255, 255)"); await expect(table).toHaveCSS("backdrop-filter", "none");
    await capture("records-desktop");
    const scroller = table.getByRole("region", { name: /table; scroll horizontally/ }); await scroller.focus();
    await expect(scroller).toBeFocused(); await expect(scroller).toHaveCSS("outline-offset", "-2px");
    await page.getByRole("button", { name: /^Notifications, / }).click();
    const popup = page.locator('[data-slot="popover-content"]');
    await expect(popup).toHaveCSS("backdrop-filter", "blur(16px)"); await expect(popup.getByRole("button", { name: "Mark all as read", exact: true })).toBeEnabled();
    assert.ok((await popup.boundingBox())!.height <= 416);
    const list = popup.getByRole("region", { name: "Demonstration notification list" });
    assert.ok(await list.evaluate(node => node.scrollHeight > node.clientHeight));
    await capture("notifications-desktop"); await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 390, height: 1000 }); await capture("records-mobile");
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
  });
}

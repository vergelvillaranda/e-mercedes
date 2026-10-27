import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

/** Same-machine compiled shell measurements. Mocked identity, no hosted data.
 * Counts are deterministic evidence; timings are not production latency claims. */
export async function runShellAcceptance(page: Page, origin: string, report: (name: string, run: () => Promise<void>) => Promise<void>, baseline = false) {
  const directory = ".r03-artifacts/shell-review"; mkdirSync(directory, { recursive: true });
  const requests: string[] = [];
  const listener = (request: import("@playwright/test").Request) => {
    const url = new URL(request.url()); if (url.origin === origin && url.searchParams.has("_rsc")) requests.push(url.pathname);
  };
  page.on("request", listener);
  const visit = async () => {
    await page.mouse.move(0, 0); await page.goto(origin + "/navigation-preview");
    const account = page.getByRole("button", { name: "Account menu", exact: true });
    await account.click(); await expect(page.getByRole("menu")).toBeVisible(); await page.keyboard.press("Escape");
  };
  try {
    await page.setViewportSize({ width: 1440, height: 900 }); await page.emulateMedia({ reducedMotion: "no-preference" });
    requests.length = 0; await visit();
    // A measurement settling interval only, never an application delay.
    await page.waitForTimeout(800);
    const initial = [...new Set(requests)], menuMs: number[] = [], navigationMs: number[] = [];
    if (!baseline) assert.deepEqual(initial.filter(path => path !== "/navigation-preview/details"), [], "No unsolicited shared-shell route prefetches");
    for (let i = 0; i < 5; i++) {
      menuMs.push(await page.evaluate(async () => {
        const start = performance.now(); document.querySelector<HTMLButtonElement>('[aria-label="Account menu"]')!.click();
        while (performance.now() - start < 2000) {
          await new Promise(requestAnimationFrame);
          const menu = document.querySelector<HTMLElement>('[role="menu"]');
          if (menu && menu.getBoundingClientRect().width > 0 && getComputedStyle(menu).visibility !== "hidden") return Math.round(performance.now() - start);
        }
        return 2000;
      }));
      await page.keyboard.press("Escape");
    }
    for (let i = 0; i < 3; i++) {
      await visit(); const start = performance.now(); await page.getByRole("link", { name: "Open synthetic destination", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Synthetic navigation destination", exact: true })).toBeVisible();
      navigationMs.push(Math.round(performance.now() - start));
    }
    process.stdout.write(JSON.stringify({ shellProfile: { phase: baseline ? "before" : "after", idleRscRequests: initial.length, idleRscPaths: initial, menuVisibleMs: menuMs, clientTransitionMs: navigationMs }, authentication: "mocked", hostedAccess: false }) + "\n");
    await report("shared header controls fit mobile, tablet and desktop without overlap", async () => {
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 }); await visit();
        const result = await page.locator(".workspace-topbar").evaluate(header => {
          const buttons = [...header.querySelectorAll<HTMLElement>('button,[aria-label="Open global search"]')]
            .filter(node => node.getBoundingClientRect().width > 0 && getComputedStyle(node).visibility !== "hidden")
            .map(node => { const b = node.getBoundingClientRect(); return { name: node.getAttribute("aria-label"), left: b.left, right: b.right, top: b.top, bottom: b.bottom }; });
          return { overflow: document.documentElement.scrollWidth > innerWidth, buttons, outside: buttons.some(b => b.left < 0 || b.right > innerWidth),
            overlap: buttons.some((a, i) => buttons.slice(i + 1).some(b => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom && a.bottom > b.top)) };
        });
        assert.equal(result.overflow, false, `Page overflow at ${width}px`); assert.equal(result.outside, false, `Header control outside viewport at ${width}px`);
        assert.equal(result.overlap, false, `Header controls overlap at ${width}px`);
        if (!baseline && width < 768) assert.ok(result.buttons.every(button => button.right - button.left >= 43 && button.bottom - button.top >= 43), `Mobile header touch targets at ${width}px`);
        if (width === 390 || width === 1440) await page.screenshot({ path: `${directory}/${baseline ? "before" : "after"}-${width}.png`, animations: "disabled" });
      }
    });
    if (!baseline) await report("sidebar prefetch waits for pointer or keyboard intent and preserves native navigation", async () => {
      await page.setViewportSize({ width: 1440, height: 1000 }); requests.length = 0; await visit();
      const sidebar = page.locator(".desktop-sidebar"), link = sidebar.getByRole("link", { name: "Global Search", exact: true });
      assert.ok(!requests.includes("/search"), "Search must not prefetch before intent");
      const hoverRequest = page.waitForRequest(request => { const u = new URL(request.url()); return u.pathname === "/dashboard" && u.searchParams.has("_rsc"); });
      await sidebar.getByRole("link", { name: "Dashboard", exact: true }).hover(); await hoverRequest;
      const focusRequest = page.waitForRequest(request => { const u = new URL(request.url()); return u.pathname === "/search" && u.searchParams.has("_rsc"); });
      await page.evaluate(() => Reflect.set(window, "__shellProbe", "retained"));
      await link.focus(); await focusRequest; await page.keyboard.press("Enter"); await expect(page).toHaveURL(origin + "/search");
      assert.equal(await page.evaluate(() => Reflect.get(window, "__shellProbe")), "retained");
    });
    await report("mobile navigation traps/restores focus and reduced motion stays static", async () => {
      await page.setViewportSize({ width: 390, height: 700 }); await page.emulateMedia({ reducedMotion: "reduce" }); await visit();
      const trigger = page.getByRole("button", { name: "Open navigation", exact: true }); await trigger.click();
      const dialog = page.getByRole("dialog", { name: "Workspace navigation", exact: true }); await expect(dialog).toBeVisible();
      await dialog.getByRole("link", { name: "Dashboard", exact: true }).focus(); await expect(dialog.getByRole("link", { name: "Dashboard", exact: true })).toBeFocused();
      await page.keyboard.press("Escape"); await expect(trigger).toBeFocused();
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByRole("button", { name: "Collapse application sidebar", exact: true }).click(); await expect(page.locator(".desktop-sidebar")).toHaveCSS("width", "76px");
      assert.ok(await page.locator(".desktop-sidebar").evaluate(node => parseFloat(getComputedStyle(node).transitionDuration) < 0.001));
    });
    if (!baseline) await report("shared navigation changes preserve desktop/mobile form validation, cancellation and focus", async () => {
      await page.context().addCookies([{ name: "tupad-preview-scope", value: "full", url: origin }]);
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 }); await page.goto(origin + "/programs/tupad/applicants");
        const add = page.getByRole("button", { name: "Add Participant", exact: true }); await add.click();
        const drawer = page.getByRole("dialog", { name: "Add Participant", exact: true }); await expect(drawer).toBeVisible();
        await drawer.getByRole("button", { name: "Continue", exact: true }).click();
        await expect(drawer.getByLabel(/^First name\s*\(required\)$/)).toHaveAttribute("aria-invalid", "true");
        await page.keyboard.press("Escape");
        await expect(drawer).toHaveCount(0); await expect(add).toBeFocused();
      }
      await page.context().clearCookies({ name: "tupad-preview-scope" });
    });
  } finally { page.off("request", listener); }
}

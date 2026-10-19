import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { assertCircularIco, assertCircularPng } from "./favicon-assertions";
export async function runUiAcceptance(page: Page, origin: string, scenario: (name: string, run: () => Promise<void>) => Promise<void>) {
  const bell = () => page.getByRole("button", { name: /^Notifications, / });
  const panel = () => page.locator('[data-slot="popover-content"]');
  const toast = () => page.locator('[data-sonner-toast]');
  await scenario("compiled PESO shell, metadata and real icon requests match derived assets", async () => {
    await page.setViewportSize({ width: 1440, height: 1000 }); await page.goto(origin + "/ui-preview");
    await expect(page).toHaveTitle("e-PESO Mercedes");
    await expect(page.getByRole("complementary", { name: "Desktop workspace sidebar" }).getByRole("img", { name: "PESO — Public Employment Service Office" })).toBeVisible();
    assert.ok(await page.getByRole("img", { name: "PESO — Public Employment Service Office" }).evaluate(el => (el as HTMLImageElement).naturalWidth > 0));
    const icons = await page.locator('link[rel="icon"]').evaluateAll(links => links.map(el => (el as HTMLLinkElement).href));
    assert.deepEqual(icons.map(url => new URL(url).pathname).sort(), ["/favicon.ico", "/icon.png"]);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
    assert.equal(new URL(await page.locator('link[rel="apple-touch-icon"]').getAttribute("href") ?? "", origin).pathname, "/apple-icon.png");
    for (const name of ["favicon.ico", "icon.png", "apple-icon.png"]) {
      const response = await page.request.get(origin + "/" + name); assert.equal(response.status(), 200);
      assert.match(response.headers()["content-type"], name === "favicon.ico" ? /^image\/(?:x-icon|vnd\.microsoft\.icon)/ : /^image\/png/);
      const bytes = await response.body();
      assert.equal(createHash("sha256").update(bytes).digest("hex"), createHash("sha256").update(readFileSync("src/app/" + name)).digest("hex"));
      if (name === "favicon.ico") await assertCircularIco(bytes);
      else await assertCircularPng(bytes, name === "icon.png" ? 64 : 180);
      // Exercise the exact content-hashed URL Next places in <head>. Playwright
      // intentionally aborts bare /favicon.ico image requests when routing is on.
      const iconUrl = name === "apple-icon.png"
        ? await page.locator('link[rel="apple-touch-icon"]').getAttribute("href")
        : icons.find(url => new URL(url).pathname === "/" + name);
      assert.ok(iconUrl);
      const corners = await page.evaluate(async url => {
        const image = new Image(); image.src = url; await image.decode();
        const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d")!; context.drawImage(image, 0, 0);
        return [[0, 0], [canvas.width - 1, 0], [0, canvas.height - 1], [canvas.width - 1, canvas.height - 1]].map(([x, y]) => context.getImageData(x, y, 1, 1).data[3]);
      }, iconUrl);
      assert.deepEqual(corners, [0, 0, 0, 0], "browser decoder must retain transparent corners");
    }
    await expect(page.locator('meta[name="application-name"]')).toHaveAttribute("content", "e-PESO Mercedes");
  });
  await scenario("compiled notification read state, keyboard focus and reload behavior are local only", async () => {
    await bell().focus(); await page.keyboard.press("Enter");
    await expect(panel().getByRole("heading", { name: "Notifications", exact: true })).toBeFocused();
    await expect(panel()).toContainText("8 unread"); await expect(panel()).toContainText("Fictional activity");
    await panel().getByRole("button", { name: "Mark TUPAD activity as read", exact: true }).click();
    await expect(panel()).toContainText("7 unread"); await expect(panel().getByRole("link", { name: "Open TUPAD", exact: true })).toBeFocused();
    await panel().getByRole("button", { name: "Mark all as read", exact: true }).click();
    await expect(panel()).toContainText("0 unread"); await expect(panel().getByRole("button", { name: "Mark all as read", exact: true })).toBeDisabled();
    await page.keyboard.press("Escape"); await expect(bell()).toBeFocused();
    await page.reload(); await expect(bell()).toHaveAccessibleName("Notifications, 8 unread demonstration activities");
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
  });
  await scenario("compiled server projection excludes unauthorized titles, counts and links before hydration", async () => {
    const response = await page.request.get(origin + "/ui-preview?scope=tupad"), html = await response.text();
    assert.doesNotMatch(html, /demo-activity-spes|demo-activity-job_referrals|demo-activity-tesda/);
    await page.goto(origin + "/ui-preview?scope=tupad"); await bell().click();
    const links = await panel().getByRole("link").evaluateAll(els => els.map(el => el.getAttribute("href")));
    assert.ok(links.length > 0 && links.every(href => ["/programs/tupad", "/calendar"].includes(href!)));
    await expect(panel()).not.toContainText("SPES"); await expect(panel()).not.toContainText("Fictional UI Operator");
    assert.doesNotMatch(await panel().textContent() ?? "", /DEMO-CONTACT|@|source_file|allowance|submission_id/);
  });
  await scenario("compiled empty notification state has no fabricated activity or available read actions", async () => {
    await page.goto(origin + "/ui-preview?scope=none"); await expect(bell()).toHaveAccessibleName("Notifications, 0 unread demonstration activities");
    await bell().click(); await expect(panel().getByText("No demonstration notifications", { exact: true })).toBeVisible();
    await expect(panel().getByRole("link")).toHaveCount(0); await expect(panel().getByRole("button", { name: "Mark all as read", exact: true })).toBeDisabled();
  });
  await scenario("compiled demonstration success toast follows actual in-memory create and preserves filters", async () => {
    await page.goto(origin + "/ui-preview"); await page.getByRole("searchbox").fill("Fictional Toast Student");
    await page.getByRole("button", { name: "Add SPES application (demo)", exact: true }).click();
    const dialog = page.getByRole("dialog"); await dialog.getByLabel(/^Student Name/).fill("Fictional Toast Student");
    await expect(toast()).toHaveCount(0); await dialog.getByRole("button", { name: "Save record", exact: true }).click();
    await expect(toast()).toContainText("Demonstration record created"); await expect(toast()).toContainText("No live database changes");
    await expect(toast()).toHaveCSS("pointer-events", "none");
    await expect(toast().getByRole("button", { name: "Close toast", exact: true })).toHaveCSS("pointer-events", "auto");
    await expect(page.getByRole("searchbox")).toHaveValue("Fictional Toast Student");
    await expect(page.getByRole("button", { name: /View SPES details for Fictional Toast Student/ })).toBeVisible();
    await page.getByRole("button", { name: /Edit SPES Fictional Toast Student/ }).click();
    await dialog.getByLabel(/^School/).fill("Fictional Toast School"); await dialog.getByRole("button", { name: "Save record", exact: true }).click();
    await expect(toast().filter({ hasText: "Demonstration record updated" })).toHaveCount(1);
  });
  await scenario("compiled invalid, denied and unexpected failures show no success or raw diagnostic", async () => {
    await page.goto(origin + "/ui-preview"); await page.getByRole("button", { name: "Open feedback checks", exact: true }).click();
    const dialog = page.getByRole("dialog"), input = dialog.getByLabel("Demonstration label", { exact: true });
    await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(input).toBeFocused();
    await expect(toast()).toContainText("Review the highlighted fields");
    await input.fill("denied"); await dialog.getByRole("button", { name: "Save record", exact: true }).click();
    await expect(toast()).toContainText("This operation is not permitted");
    await input.fill("failure"); await dialog.getByRole("button", { name: "Save record", exact: true }).click();
    await expect(toast()).toContainText("Changes could not be saved");
    await expect(page.locator("body")).not.toContainText("SYNTHETIC_PRIVATE_PROVIDER_DETAIL"); await expect(toast()).not.toContainText("created");
    await page.keyboard.press("Escape");
  });
  await scenario("compiled mobile shell, notification scrolling and reduced-motion behavior remain usable", async () => {
    await page.setViewportSize({ width: 375, height: 900 }); await page.emulateMedia({ reducedMotion: "reduce" }); await page.goto(origin + "/ui-preview");
    await page.getByRole("button", { name: "Open navigation", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Workspace navigation" }).getByRole("img", { name: "PESO — Public Employment Service Office" })).toBeVisible();
    await page.keyboard.press("Escape"); await expect(page.getByRole("button", { name: "Open navigation", exact: true })).toBeFocused();
    await bell().click(); assert.ok(await panel().evaluate(el => el.getBoundingClientRect().width <= innerWidth - 24));
    assert.ok(await panel().evaluate(el => parseFloat(getComputedStyle(el).animationDuration) <= 0.001));
    await page.keyboard.press("Escape"); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });
  await scenario("compiled login composition uses the actual brand and form without registration or network auth", async () => {
    await page.goto(origin + "/ui-preview?login=1");
    await expect(page.getByRole("img", { name: "PESO — Public Employment Service Office" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in to your workspace", exact: true })).toBeVisible();
    await expect(page.getByLabel("Email address", { exact: true })).toBeVisible();
    await expect(page.getByText("Public registration is not available.", { exact: false })).toBeVisible();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
}

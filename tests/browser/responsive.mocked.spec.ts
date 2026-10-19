import { test, expect } from "@playwright/test";

const origin = "http://127.0.0.1:4318";
const routes = ["/dashboard?mode=demonstration", "/programs/tupad", "/programs/spes", "/programs/livelihood", "/programs/ofw", "/programs/tesda", "/job-seekers", "/job-referrals", "/cdsp", "/gip", "/arta", "/calendar", "/search", "/reports", "/profile", "/administration/settings", "/administration/users"];
for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) test(`all seventeen synthetic workspaces fit ${width}px without losing controls`, async ({ page, context, request }) => {
  expect(await (await request.get("/__r03/health")).json()).toEqual({ r03SyntheticOnly: true, auth: "mocked", database: "memory", nextWireProtocol: false });
  await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.emulateMedia({ reducedMotion: "reduce" }); await page.setViewportSize({ width, height: 900 });
  await page.goto("/login"); await page.getByLabel("Email address", { exact: true }).fill("operator@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("Synthetic-only-password-123!"); await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(origin + "/dashboard");
  const errors: string[] = []; page.on("pageerror", () => errors.push("runtime error"));
  for (const route of routes) {
    await page.goto(route); await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), { message: route + " page width" }).toBe(true);
    for (const control of await page.locator('input:not([type=hidden]), select').all()) {
      if (await control.isVisible()) expect(await control.evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; }), route + " control bounds").toBe(true);
    }
    if (route === "/programs/spes") {
      const scroller = page.getByRole("region", { name: /table; scroll horizontally/ });
      await expect(scroller).toHaveAttribute("tabindex", "0"); await expect(scroller).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(scroller.locator("..")).toHaveCSS("background-color", "rgb(255, 255, 255)");
    }
  }
  expect(errors).toEqual([]); expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

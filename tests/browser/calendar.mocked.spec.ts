import { test as base, expect, type Page } from "@playwright/test";

const origin = "http://127.0.0.1:4318";
const test = base.extend<{ offlineCalendar: void }>({ offlineCalendar: [async ({ context, request }, use) => {
  expect(await (await request.get("/__r03/health")).json()).toEqual({ r03SyntheticOnly: true, auth: "mocked", database: "memory", nextWireProtocol: false });
  const external: string[] = [];
  await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : (external.push("External request refused"), route.abort()));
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
async function workspace(page: Page, scenario: Record<string, unknown> = {}, query = "") { await login(page, scenario); await page.goto("/calendar" + query); }
const events = (page: Page) => page.getByRole("list", { name: "Activities in displayed month" });
const add = (page: Page) => page.getByRole("button", { name: "Create Event (demo)", exact: true });
const label = (name: string) => new RegExp(`^${name}(?:\\s*\\(required\\))?$`);
const firstTitle = "Fictional job fair activity";
async function create(page: Page, title = "Fictional new activity") {
  await add(page).click(); const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label("Title")).fill(title);
  await dialog.getByLabel(label("Event Date")).fill("2026-10-03");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test("calendar boots with five types, multiple events per day and explicit synthetic notice", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.name)); await workspace(page);
  await expect(page.getByRole("heading", { name: "Calendar of Activities", exact: true })).toBeVisible();
  await expect(page.getByLabel("Calendar demonstration notice")).toContainText("fictional general-office activities");
  await expect(events(page).getByRole("listitem")).toHaveCount(6);
  await expect(page.getByRole("list", { name: "Activity type legend" }).getByRole("listitem")).toHaveCount(5);
  await expect(page.getByRole("button", { name: /^Today, Friday, October 16th, 2026/ })).toBeVisible();
  expect(errors).toEqual([]);
});
test("month navigation, reporting month and Today work with stable keyboard focus", async ({ page }) => {
  await workspace(page);
  const next = page.getByRole("button", { name: "Go to the Next Month" }); await next.focus(); await page.keyboard.press("Enter");
  await expect(page.getByText("November 2026", { exact: true })).toBeVisible(); await expect(next).toBeFocused();
  await page.getByRole("button", { name: "Go to the Previous Month" }).click();
  await expect(events(page).getByRole("listitem")).toHaveCount(6);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Today, Friday, October 16th, 2026, selected$/ })).toBeVisible();
  await expect(page.getByText("No demonstration activities for this selection.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reporting month", exact: true }).click(); await expect(events(page).getByRole("listitem")).toHaveCount(6);
});
test("keyboard date selection shows both events and retains focus", async ({ page }) => {
  await workspace(page); const day = page.getByRole("button", { name: /^Saturday, October 3rd, 2026/ });
  await day.focus(); await page.keyboard.press("Enter"); await expect(events(page).getByRole("listitem")).toHaveCount(2); await expect(day).toBeFocused();
  await page.keyboard.press("Enter"); await expect(events(page).getByRole("listitem")).toHaveCount(6);
  await day.press("ArrowRight"); await expect(page.getByRole("button", { name: /^Sunday, October 4th, 2026/ })).toBeFocused();
});
test("type filter changes event list and indicators without changing underlying records", async ({ page }) => {
  await workspace(page); await page.getByLabel("Filter by event type").selectOption("Training");
  await expect(events(page).getByRole("listitem")).toHaveCount(1); await expect(events(page)).toContainText("Fictional training activity");
  await page.getByLabel("Filter by event type").selectOption("Meeting"); await expect(events(page).getByRole("listitem")).toHaveCount(2);
  await page.getByLabel("Filter by event type").selectOption("all"); await expect(events(page).getByRole("listitem")).toHaveCount(6);
});
test("details render all event fields, missing values and restore initiating focus", async ({ page }) => {
  await workspace(page); const trigger = page.getByRole("button", { name: "View event Fictional deadline activity", exact: true });
  await trigger.focus(); await page.keyboard.press("Enter"); const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Fictional deadline activity", exact: true })).toBeFocused();
  for (const field of ["Title", "Event Date", "Event Time", "Location", "Event Type"]) await expect(dialog.locator("dt").getByText(field, { exact: true })).toBeVisible();
  await expect(dialog.getByText("Not provided", { exact: true })).toHaveCount(2);
  await page.keyboard.press("Escape"); await expect(trigger).toBeFocused();
});
test("create uses selected date, accepts optional blanks and remains in memory", async ({ page }) => {
  await workspace(page); await page.getByRole("button", { name: /^Saturday, October 3rd, 2026/ }).click();
  await add(page).click(); const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(label("Event Date"))).toHaveValue("2026-10-03"); await expect(dialog.getByLabel(label("Event Type"))).toHaveValue("Other");
  await dialog.getByLabel(label("Title")).fill("Fictional newly created"); await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(events(page).getByRole("listitem")).toHaveCount(3); await expect(add(page)).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Fictional event created" })).toContainText("memory only");
  await page.reload(); await expect(events(page).getByRole("listitem")).toHaveCount(6); await expect(page.getByRole("button", { name: "View event Fictional newly created", exact: true })).toHaveCount(0);
});
test("required, invalid date and time validation focus the first invalid control", async ({ page }) => {
  await workspace(page); await add(page).click(); const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label("Event Date")).fill(""); await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(dialog.getByText("Enter an event title.", { exact: true })).toBeVisible(); await expect(dialog.getByLabel(label("Title"))).toBeFocused();
  await dialog.getByLabel(label("Title")).fill("Fictional invalid time"); await dialog.getByLabel(label("Event Date")).fill("2026-10-03");
  await dialog.getByLabel(label("Event Time")).fill("24:00"); await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(dialog.getByText("Use 24-hour HH:mm or leave blank.", { exact: true })).toBeVisible();
  await expect(dialog.getByLabel(label("Event Time"))).toBeFocused();
});
test("edit prepopulates and preserves month, selected date and type filtering", async ({ page }) => {
  await workspace(page); await page.getByLabel("Filter by event type").selectOption("Job Fair");
  await page.getByRole("button", { name: /^Saturday, October 3rd, 2026/ }).click();
  const trigger = page.getByRole("button", { name: `Edit event ${firstTitle}`, exact: true }); await trigger.click();
  const dialog = page.getByRole("dialog"); await expect(dialog.getByLabel(label("Event Time"))).toHaveValue("09:30");
  await expect(dialog.getByLabel(label("Location"))).toHaveValue("Fictional demonstration hall");
  await dialog.getByLabel(label("Title")).fill("Fictional edited fair"); await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByLabel("Filter by event type")).toHaveValue("Job Fair"); await expect(events(page).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Edit event Fictional edited fair", exact: true })).toBeFocused();
});
for (const method of ["Cancel", "Escape"]) test(`dirty ${method} requires intentional discard and returns focus`, async ({ page }) => {
  await workspace(page); await add(page).click(); await page.getByRole("dialog").getByLabel(label("Title")).fill("Fictional unsaved");
  if (method === "Cancel") await page.getByRole("button", { name: "Cancel", exact: true }).click(); else await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toHaveAccessibleName("Discard unsaved changes?"); await expect(page.getByRole("button", { name: "Keep editing", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Keep editing", exact: true }).click(); await expect(page.getByRole("dialog").getByLabel(label("Title"))).toHaveValue("Fictional unsaved");
  await page.getByRole("button", { name: "Cancel", exact: true }).click(); await page.getByRole("button", { name: "Discard changes", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(add(page)).toBeFocused(); await expect(events(page).getByRole("listitem")).toHaveCount(6);
});
test("removal defaults to Cancel; confirmation removes and recovery retains details", async ({ page }) => {
  await workspace(page); const trigger = page.getByRole("button", { name: `Remove event ${firstTitle}`, exact: true }); await trigger.click();
  const dialog = page.getByRole("alertdialog"); await expect(dialog).toHaveAccessibleName("Remove fictional event?");
  await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeFocused(); await page.keyboard.press("Escape"); await expect(trigger).toBeFocused();
  await expect(events(page).getByRole("listitem")).toHaveCount(6); await trigger.click(); await dialog.getByRole("button", { name: "Remove from demonstration", exact: true }).click();
  await expect(events(page).getByRole("listitem")).toHaveCount(5); await expect(page.getByLabel("Filter by event type")).toBeFocused();
  const recovery = page.getByRole("region", { name: "Removed demonstration events" }); await expect(recovery).toContainText(firstTitle);
  await recovery.getByRole("button", { name: `Recover event ${firstTitle}`, exact: true }).click();
  await expect(events(page).getByRole("listitem")).toHaveCount(6); await expect(page.getByLabel("Filter by event type")).toBeFocused();
  await page.getByRole("button", { name: `View event ${firstTitle}`, exact: true }).click();
  await expect(page.getByRole("dialog").getByText("09:30", { exact: true })).toBeVisible();
});
for (const role of ["STAFF", "ENCODER", "VIEWER"]) test(`${role} has read-only controls without an assignment requirement for fictional general events`, async ({ page }) => {
  await workspace(page, { role }); await expect(events(page).getByRole("listitem")).toHaveCount(6);
  await expect(add(page)).toHaveCount(0); await expect(page.getByRole("button", { name: /^Edit event / })).toHaveCount(0); await expect(page.getByRole("button", { name: /^Remove event / })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Removed demonstration events" })).toHaveCount(0);
  expect(await page.locator("#r03-calendar-snapshot").textContent()).not.toMatch(/program|actor|profile|username|email/);
});
test("revoked SUPER_ADMIN manage grant is enforced without role fallback", async ({ page }) => {
  await workspace(page, { noCalendarManage: true }); await expect(add(page)).toHaveCount(0); await expect(events(page).getByRole("listitem")).toHaveCount(6);
});
test("anonymous, disabled and calendar-denied requests contain no event payload", async ({ page }) => {
  await page.goto("/calendar"); await expect(page).toHaveURL(/\/login\?next=%2Fcalendar$/); await expect(page.locator("#r03-calendar-snapshot")).toHaveCount(0);
  await login(page, { noCalendar: true }); await page.goto("/calendar"); await expect(page).toHaveURL(/\/access-denied$/); await expect(page.locator("#r03-calendar-snapshot")).toHaveCount(0);
  await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { disabled: true } }); await page.goto("/calendar");
  await expect(page).toHaveURL(/\/login\?next=%2Fcalendar&reason=access$/); await expect(page.locator("#r03-calendar-snapshot")).toHaveCount(0);
});
test("empty calendar supports creation; loading/error states have no payload and safe retry", async ({ page }) => {
  await workspace(page, {}, "?empty"); await expect(page.getByText("No demonstration activities for this selection.", { exact: true })).toBeVisible(); await create(page);
  await expect(events(page).getByRole("listitem")).toHaveCount(1);
  await page.goto("/calendar?loading"); await expect(page.getByLabel("Loading calendar")).toBeVisible(); await expect(page.locator("#r03-calendar-snapshot")).toHaveCount(0);
  await page.goto("/calendar?error"); await expect(page.getByRole("alert")).toContainText("Calendar unavailable"); await expect(page.locator("#r03-calendar-snapshot")).toHaveCount(0);
  await page.getByRole("button", { name: "Try again", exact: true }).click(); await expect(events(page).getByRole("listitem")).toHaveCount(6);
});
for (const width of [375, 768, 1440]) test(`calendar and dialogs remain usable at ${width}px with focus contained`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await workspace(page); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await add(page).focus(); await page.keyboard.press("Enter"); const dialog = page.getByRole("dialog"); await expect(dialog.getByLabel(label("Title"))).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  // Base UI's leading focus guard enqueues the wrap on requestAnimationFrame.
  // Await the actual last tabbable target, rather than sampling the guard.
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  expect(await dialog.evaluate(node => node.contains(document.activeElement))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); await page.keyboard.press("Escape"); await expect(add(page)).toBeFocused();
});
test("date-only create and details do not shift in a western browser timezone", async ({ browser }) => {
  const context = await browser.newContext({ timezoneId: "America/Los_Angeles", serviceWorkers: "block" });
  try {
    await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage(); await workspace(page); await create(page, "Fictional timezone event");
    await page.getByRole("button", { name: "View event Fictional timezone event", exact: true }).click(); await expect(page.getByRole("dialog").getByText("2026-10-03", { exact: true })).toBeVisible();
  } finally { await context.close(); }
});

import { test as base, expect, type Page } from "@playwright/test";

const origin = "http://127.0.0.1:4318";
const test = base.extend<{ isolatedRecords: void }>({ isolatedRecords: [async ({ context, request }, use) => {
  expect(await (await request.get("/__r03/health")).json()).toEqual({ r03SyntheticOnly: true, auth: "mocked", database: "memory", nextWireProtocol: false });
  const violations: string[] = [];
  await context.route("**/*", (route) => {
    if (new URL(route.request().url()).origin !== origin) { violations.push("External request"); return route.abort(); }
    return route.continue();
  });
  await use(); expect(violations).toEqual([]);
}, { auto: true }] });

async function login(page: Page, scenario: Record<string, unknown> = {}) {
  await page.goto("/login");
  if (Object.keys(scenario).length) await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: scenario });
  await page.getByLabel("Email address").fill("operator@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("Synthetic-only-password-123!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(origin + "/dashboard");
}
async function openTupad(page: Page) {
  await login(page);
  await page.getByRole("link", { name: "TUPAD demonstration workspace" }).click();
  await expect(page.getByRole("table")).toBeVisible();
}
async function components(page: Page, query = "") {
  await login(page);
  await page.goto("/__r03/records-components" + query);
}
const dataRows = (page: Page) => page.locator("tbody tr");

test("components: fixture bundle boots without runtime errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/login"); await page.waitForLoadState("networkidle");
  expect(errors).toEqual([]);
  await expect(page.getByRole("heading", { name: "Sign in to your workspace" })).toBeVisible();
});

test("TUPAD: protected navigation shows only labelled temporary fixtures", async ({ page }) => {
  await openTupad(page);
  await expect(page.getByRole("heading", { name: "TUPAD Applicants" })).toBeVisible();
  await expect(page.getByLabel("Demonstration data notice")).toContainText("not real government records");
  await expect(dataRows(page)).toHaveCount(10);
  await expect(page.getByRole("button", { name: "Add TUPAD applicant (demo)", exact: true })).toBeVisible();
  for (const label of ["Add", "Edit", "Delete", "Import", "Export", "Save record"]) await expect(page.getByRole("button", { name: label, exact: true })).toHaveCount(0);
  await expect(page.locator("tbody")).toContainText("Pending");
  await page.reload(); await expect(dataRows(page)).toHaveCount(10);
});
test("TUPAD: anonymous request redirects without exposing fixture rows", async ({ page }) => {
  await page.goto("/programs/tupad");
  await expect(page).toHaveURL(origin + "/login?next=%2Fprograms%2Ftupad");
  await expect(dataRows(page)).toHaveCount(0);
});
test("TUPAD: assigned VIEWER can browse, unassigned STAFF is denied", async ({ page }) => {
  await login(page, { role: "STAFF" }); await page.goto("/programs/tupad");
  await expect(page).toHaveURL(origin + "/access-denied");
  await expect(page.getByText("Demonstration Beneficiary 01")).toHaveCount(0);
  await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { role: "VIEWER", assignedTupad: true } });
  await page.goto("/programs/tupad"); await expect(dataRows(page)).toHaveCount(10);
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
});
test("TUPAD: SUPER_ADMIN never bypasses revoked view permission", async ({ page }) => {
  await login(page, { noTupad: true }); await page.goto("/programs/tupad");
  await expect(page).toHaveURL(origin + "/access-denied"); await expect(dataRows(page)).toHaveCount(0);
});
test("table: pagination, page size and sorting work with semantic headers", async ({ page }) => {
  await openTupad(page);
  await expect(page.getByRole("button", { name: "Previous", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(dataRows(page)).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await page.getByLabel("Rows per page").selectOption("20");
  await expect(dataRows(page)).toHaveCount(20); await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  const sort = page.getByRole("button", { name: "Sort by Beneficiary", exact: true });
  await sort.click(); await expect(sort.locator("..")).toHaveAttribute("aria-sort", "ascending");
  await sort.click(); await expect(dataRows(page).first()).toContainText("Beneficiary 24");
  await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
});
test("table: debounced search, combined filters, page reset and clear focus", async ({ page }) => {
  await openTupad(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const search = page.getByLabel("Search TUPAD demonstration records");
  await search.fill("batch b");
  await expect(page.getByRole("status")).toContainText("of 12 records");
  await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await page.getByLabel("Status", { exact: true }).selectOption("Pending");
  await expect(dataRows(page)).toHaveCount(3);
  await search.fill("no matching fictional record");
  await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("0 records");
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toBeFocused(); await expect(dataRows(page)).toHaveCount(6);
});
test("table: rapid input applies the latest debounced term only", async ({ page }) => {
  await openTupad(page);
  const search = page.getByLabel("Search TUPAD demonstration records");
  await search.fill("DEMO-001"); await search.fill("DEMO-024");
  await expect(dataRows(page)).toHaveCount(1); await expect(dataRows(page)).toContainText("DEMO-024");
  await expect(search).toBeFocused();
});
test("table: search waits for the 300ms debounce interval", async ({ page }) => {
  await openTupad(page);
  await page.clock.install({ time: new Date("2026-10-14T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-10-14T00:01:00Z"));
  await page.getByLabel("Search TUPAD demonstration records").fill("DEMO-024");
  await expect(page.getByText("Updating results…", { exact: true })).toBeVisible();
  await page.clock.runFor(299); await expect(dataRows(page)).toHaveCount(10);
  await page.clock.runFor(1); await expect(dataRows(page)).toHaveCount(1);
  await expect(dataRows(page)).toContainText("DEMO-024");
});
test("components: loading, initial empty and sanitized retryable error states", async ({ page }) => {
  await components(page, "?loading");
  await expect(page.getByRole("status", { name: "Loading Fixture records" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await page.goto("/__r03/records-components?empty");
  await expect(page.getByRole("heading", { name: "No records yet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await page.goto("/__r03/records-components?error");
  await expect(page.getByRole("alert")).toContainText("Records could not be loaded");
  await page.getByRole("button", { name: "Try again" }).click(); await expect(dataRows(page)).toHaveCount(1);
});
test("components: denied capabilities omit forms and sensitive actions", async ({ page }) => {
  await components(page, "?denied");
  for (const name of ["Restricted action", "Create fixture", "Archive fixture"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
});
test("form: validation, invalid-field focus, pending and success", async ({ page }) => {
  await components(page);
  const trigger = page.getByRole("button", { name: "Create fixture", exact: true });
  await trigger.click(); const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Create synthetic fixture");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  const input = page.getByLabel("Reference label");
  await expect(input).toHaveAttribute("aria-invalid", "true"); await expect(input).toBeFocused();
  await expect(page.getByText("Enter at least 3 characters.")).toBeVisible();
  await input.fill("Valid synthetic label"); await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Record saved successfully" })).toBeVisible();
  await expect(page.getByText("Saved fixtures: 1. Confirmed actions: 0.")).toBeVisible();
});
test("form: edit defaults, cancel/Escape focus return and generic failure", async ({ page }) => {
  await components(page, "?edit&saveFails");
  const trigger = page.getByRole("button", { name: "Edit fixture", exact: true });
  await trigger.click(); await expect(page.getByLabel("Reference label")).toHaveValue("Existing synthetic label");
  await page.keyboard.press("Escape"); await expect(trigger).toBeFocused();
  await trigger.click(); await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("The record could not be saved. Please try again.");
  await expect(page.getByText("SYNTHETIC_PRIVATE_DIAGNOSTIC")).toHaveCount(0);
  await expect(page.getByLabel("Reference label")).toHaveValue("Existing synthetic label");
  await page.getByRole("button", { name: "Cancel", exact: true }).click(); await expect(trigger).toBeFocused();
});
test("confirmation: cancellation is safe, keyboard focus is trapped, success once", async ({ page }) => {
  await components(page);
  const trigger = page.getByRole("button", { name: "Archive fixture", exact: true });
  await trigger.click(); const dialog = page.getByRole("alertdialog");
  await expect(dialog).toHaveAccessibleName("Archive synthetic fixture?");
  await expect(page.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  await page.keyboard.press("Tab"); await expect(page.getByRole("button", { name: "Confirm archive" })).toBeFocused();
  await page.keyboard.press("Tab"); await expect(page.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  await page.keyboard.press("Enter"); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
  await expect(page.getByText("Saved fixtures: 0. Confirmed actions: 0.")).toBeVisible();
  await trigger.click(); await page.getByRole("button", { name: "Confirm archive" }).click();
  await expect(page.getByRole("button", { name: "Working…" })).toBeDisabled();
  await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
  await expect(page.getByText("Saved fixtures: 0. Confirmed actions: 1.")).toBeVisible();
});
test("confirmation: rejected handler retains dialog without exposing diagnostics", async ({ page }) => {
  await components(page, "?confirmFails"); await page.getByRole("button", { name: "Archive fixture", exact: true }).click();
  await page.getByRole("button", { name: "Confirm archive" }).click();
  await expect(page.getByRole("alert")).toHaveText("The action could not be completed. Please try again.");
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(page.getByText("SYNTHETIC_PRIVATE_DIAGNOSTIC")).toHaveCount(0);
});
for (const width of [375, 768]) test(`TUPAD: responsive table and keyboard controls at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await openTupad(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const region = page.getByRole("region", { name: /TUPAD demonstration records table/ });
  await region.focus(); await expect(region).toBeFocused();
  const sort = page.getByRole("button", { name: "Sort by Beneficiary", exact: true });
  await sort.focus(); await page.keyboard.press("Enter"); await expect(sort.locator("..")).toHaveAttribute("aria-sort", "ascending");
  const next = page.getByRole("button", { name: "Next", exact: true }); await next.focus(); await page.keyboard.press("Enter");
  await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
});

test("TUPAD directory keeps typing focus across server results and sends bounded page/filter/sort changes",async({page})=>{
  await login(page);await page.goto(origin+"/__r03/records-components?live-directory");
  const query=page.getByTestId("directory-query"),input=page.getByRole("searchbox",{name:"Search TUPAD records"});
  await input.fill("First");await expect(query).toContainText('"search":"First"');await expect(input).toBeFocused();
  await input.press("End");await input.pressSequentially(" Second");await expect(query).toContainText('"search":"First Second"');await expect(input).toBeFocused();
  await page.getByRole("button",{name:"Clear Filters"}).click();await expect(query).toContainText('"search":""');
  await page.getByRole("button",{name:"Next",exact:true}).click();await expect(query).toContainText('"page":2');await expect(page.getByText("Fictional Participant 21",{exact:true})).toBeVisible();
  await page.getByLabel("Rows per page",{exact:true}).selectOption("50");await expect(query).toContainText('"pageSize":50');await expect(query).toContainText('"page":1');
  await page.getByLabel("Year",{exact:true}).selectOption("2026");await expect(query).toContainText('"year":2026');
  await page.getByRole("button",{name:"Workdays",exact:true}).click();await expect(query).toContainText('"sort":"days"');
});

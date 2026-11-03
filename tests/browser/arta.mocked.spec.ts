import { isFixtureScriptChunk } from "./support/requests";
import { test as base, expect, type Page } from "@playwright/test";

const origin = "http://127.0.0.1:4318";
const label = (name: string) => new RegExp(`^${name}(?:\\s*\\(required\\))?$`);
const test = base.extend<{ offlineArta: void }>({ offlineArta: [async ({ context, request }, use) => {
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
async function workspace(page: Page, scenario: Record<string, unknown> = {}, query = "") {
  await login(page, scenario); await page.goto("/arta" + query);
}
const rows = (page: Page) => page.locator("tbody tr");
const add = (page: Page) => page.getByRole("button", { name: "Add ARTA record (demo)", exact: true });
const search = (page: Page) => page.getByLabel("Search ARTA demonstration records");
const edit = (page: Page, number: number) => page.getByRole("button", { name: `Edit ARTA Demonstration Transaction ${String(number).padStart(2, "0")} · demo-arta-${number}`, exact: true });
const detail = (page: Page, number: number) => page.getByRole("button", { name: `View ARTA details for Demonstration Transaction ${String(number).padStart(2, "0")} · demo-arta-${number}`, exact: true });

test("ARTA table boots with five PDF columns and explicit temporary-data notice", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await workspace(page);
  await expect(page.getByRole("heading", { name: "ARTA" })).toBeVisible();
  await expect(page.getByLabel("ARTA demonstration data notice")).toContainText("24 fictional records");
  for (const name of ["Service / Transaction", "Target Processing Days", "Month", "Actual Days", "Status"]) await expect(page.getByRole("button", { name: `Sort by ${name}`, exact: true })).toBeVisible();
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toBeVisible();
  for (const name of ["Delete", "Import", "Export"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("ARTA pagination and name/actualDays sorting work numerically, distinguishing missing and zero", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible(); await expect(rows(page).first()).toContainText("Transaction 11");
  await page.getByRole("button", { name: "Next", exact: true }).click(); await expect(rows(page)).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await page.getByLabel("Rows per page").selectOption("20"); await expect(rows(page)).toHaveCount(20);
  const sort = page.getByRole("button", { name: "Sort by Service / Transaction", exact: true });
  await sort.click(); await sort.click(); await expect(rows(page).first()).toContainText("Transaction 24");
  await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
  const actualDays = page.getByRole("button", { name: "Sort by Actual Days", exact: true });
  await actualDays.click(); await expect(rows(page).first()).toContainText("Transaction 01");
  await expect(rows(page).nth(1).locator("td").nth(2)).toHaveText("0");
  await actualDays.click(); await expect(rows(page).first().locator("td").nth(2)).toHaveText("100");
});
test("ARTA search covers every field, combines with status and resets pagination", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await search(page).fill("2026-02"); await expect(page.getByRole("status")).toContainText("of 12 records");
  await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await page.getByLabel("Status", { exact: true }).selectOption("Under Review"); await expect(rows(page)).toHaveCount(4);
  await search(page).fill("no matching fictional transaction"); await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click(); await expect(search(page)).toBeFocused(); await expect(rows(page)).toHaveCount(8);
  await page.getByLabel("Status", { exact: true }).selectOption("");
  for (const term of ["transaction 24", "100", "compliant", "under review"]) {
    await search(page).fill(term); await expect(page.getByRole("status")).not.toHaveText("0 records");
    await expect(page.getByText("Updating results…", { exact: true })).toHaveCount(0);
    await expect(rows(page).first()).toContainText(new RegExp(term.replace(".", "\\."), "i"));
  }
});
test("ARTA detail groups fields, shows missing values and returns keyboard focus", async ({ page }) => {
  await workspace(page); const trigger = detail(page, 1); await trigger.focus(); await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("ARTA record · Demonstration Transaction 01");
  await expect(dialog.getByRole("heading", { name: "ARTA record · Demonstration Transaction 01" })).toBeFocused();
  for (const name of ["Service information", "Processing information"]) await expect(dialog.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(dialog.getByText("Not provided", { exact: true })).toHaveCount(3);
  await page.keyboard.press("Escape"); await expect(trigger).toBeFocused();
  await detail(page, 4).click(); await expect(page.getByRole("dialog").getByText("0", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to records", exact: true }).click(); await expect(detail(page, 4)).toBeFocused();
});
test("ARTA detail preserves search, filter, sort and page size", async ({ page }) => {
  await workspace(page); await search(page).fill("2026-02");
  await page.getByLabel("Status", { exact: true }).selectOption("Under Review");
  await expect(rows(page)).toHaveCount(4);
  await page.getByLabel("Rows per page").selectOption("20");
  const sort = page.getByRole("button", { name: "Sort by Service / Transaction", exact: true }); await sort.click(); await sort.click();
  await detail(page, 24).click(); await page.getByRole("button", { name: "Back to records", exact: true }).click();
  await expect(search(page)).toHaveValue("2026-02"); await expect(page.getByLabel("Status", { exact: true })).toHaveValue("Under Review");
  await expect(page.getByLabel("Rows per page")).toHaveValue("20"); await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).first()).toContainText("Transaction 24"); await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
});
test("ARTA Create validates inline and saves only to this mounted workspace", async ({ page }) => {
  await workspace(page); const requests: string[] = [];
  expect(await page.evaluate(() => performance.getEntriesByType("resource").filter(entry => entry.name.includes("/__r03/chunks/")).length)).toBe(0);
  const chunks: string[] = [];
  page.on("request", request => {
    if (isFixtureScriptChunk(request)) chunks.push(request.url());
    else if (request.resourceType() !== "font") requests.push(request.url());
  });
  await add(page).click(); const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/provisionally required/)).toBeVisible();
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  const service = dialog.getByLabel(label("Service / Transaction")); await expect(service).toBeFocused(); await expect(service).toHaveAttribute("aria-invalid", "true");
  await service.fill("Fictional New Transaction"); await dialog.getByLabel(label("Actual Days")).fill("1.001");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(dialog.getByLabel(label("Actual Days"))).toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel(label("Actual Days")).fill("0");
  await expect(dialog.getByLabel(label("Status"))).toHaveValue("Under Review");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(dialog).toHaveCount(0); await expect(add(page)).toBeFocused();
  await expect(page.getByLabel("ARTA demonstration data notice")).toContainText("25 fictional records");
  await search(page).fill("Fictional New Transaction"); await expect(rows(page)).toHaveCount(1); await expect(rows(page)).toContainText("0");
  expect(requests).toEqual([]);
  expect(chunks.length).toBeGreaterThan(0);
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  await page.reload(); await expect(page.getByLabel("ARTA demonstration data notice")).toContainText("24 fictional records");
});
test("ARTA duplicate-submit guard prevents double save but permits separate same-name applications", async ({ page }) => {
  await workspace(page);
  for (const count of [25, 26]) {
    await add(page).click(); await page.getByRole("dialog").getByLabel(label("Service / Transaction")).fill("Fictional Repeated Transaction");
    await page.locator('[role="dialog"] form').evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByLabel("ARTA demonstration data notice")).toContainText(`${count} fictional records`);
  }
  await search(page).fill("Fictional Repeated Transaction"); await expect(rows(page)).toHaveCount(2);
});
test("ARTA Edit prepopulates all fields and preserves pagination after saving", async ({ page }) => {
  await workspace(page); await page.getByRole("button", { name: "Next", exact: true }).click();
  const trigger = edit(page, 11); await trigger.click(); const dialog = page.getByRole("dialog");
  for (const [name, value] of Object.entries({ "Service / Transaction": "Demonstration Transaction 11", "Target Processing Days": "10", "Month": "2026-01", "Actual Days": "100", "Status": "Delayed" })) await expect(dialog.getByLabel(label(name))).toHaveValue(value);
  await dialog.getByLabel(label("Target Processing Days")).fill("4"); await dialog.getByLabel(label("Actual Days")).fill("2147483647");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused(); await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  await expect(rows(page).first()).toContainText("4"); await expect(rows(page).first()).toContainText("2147483647");
});
test("ARTA edits preserve filters and restore focus when an edited row leaves the result", async ({ page }) => {
  await workspace(page); await search(page).fill("transaction 24"); await page.getByLabel("Status", { exact: true }).selectOption("Under Review");
  await expect(rows(page)).toHaveCount(1); await edit(page, 24).click();
  await page.getByRole("dialog").getByLabel(label("Status")).selectOption("Compliant");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("transaction 24"); await expect(page.getByLabel("Status", { exact: true })).toHaveValue("Under Review");
  await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
});
test("ARTA Cancel/Escape protect unsaved changes and restore focus", async ({ page }) => {
  await workspace(page); const trigger = add(page); await trigger.click();
  await page.getByRole("dialog").getByLabel(label("Service / Transaction")).fill("Fictional Unsaved Transaction"); await page.keyboard.press("Escape");
  const confirmation = page.getByRole("alertdialog"); await expect(confirmation).toHaveAccessibleName("Discard unsaved changes?");
  await expect(confirmation.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await confirmation.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByRole("dialog").getByLabel(label("Service / Transaction"))).toHaveValue("Fictional Unsaved Transaction");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(trigger).toBeFocused();
  await expect(page.getByLabel("ARTA demonstration data notice")).toContainText("24 fictional records");
  await trigger.click(); await expect(page.getByRole("dialog").getByLabel(label("Service / Transaction"))).toHaveValue("");
});
test("ARTA anonymous and cross-program access disclose no record payload", async ({ page }) => {
  await page.goto("/arta"); await expect(page).toHaveURL(origin + "/login?next=%2Farta");
  expect(await page.content()).not.toContain('id="r03-arta-records"');
  await login(page, { role: "STAFF", assignedTupad: true });
  await page.goto("/programs/tupad"); await expect(page.getByRole("table")).toBeVisible();
  await page.goto("/arta"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain("Demonstration Transaction");
  expect(await page.content()).not.toContain('id="r03-arta-records"');
});
test("ARTA VIEWER sees records without mutations; ARTA assignment does not grant TUPAD", async ({ page }) => {
  await workspace(page, { role: "VIEWER", assignedArta: true }); await expect(rows(page)).toHaveCount(10);
  await expect(add(page)).toHaveCount(0); await expect(page.getByRole("button", { name: /^Edit ARTA/ })).toHaveCount(0);
  await detail(page, 1).click(); await expect(page.getByRole("dialog")).toBeVisible();
  await page.goto("/programs/tupad"); await expect(page).toHaveURL(origin + "/access-denied");
});
test("ARTA revoked SUPER_ADMIN grants are enforced independently", async ({ page }) => {
  await workspace(page, { noArtaCreate: true, noArtaUpdate: true });
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toHaveCount(0); await expect(edit(page, 1)).toHaveCount(0);
  await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { noArta: true } });
  await page.goto("/arta"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain('id="r03-arta-records"');
});
test("ARTA disabled account is denied before records are rendered", async ({ page }) => {
  await login(page); await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { disabled: true } });
  await page.goto("/arta"); await expect(page).toHaveURL(/\/login\?next=%2Farta&reason=access$/);
  expect(await page.content()).not.toContain('id="r03-arta-records"');
});
test("ARTA initial empty state still allows authorized synthetic creation", async ({ page }) => {
  await workspace(page, {}, "?empty"); await expect(page.getByRole("heading", { name: "No ARTA demonstration records" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await add(page).click(); await page.getByRole("dialog").getByLabel(label("Service / Transaction")).fill("Fictional First Transaction");
  await page.getByRole("button", { name: "Save record", exact: true }).click(); await expect(rows(page)).toHaveCount(1);
});
test("ARTA Month is validated inline, optional and timezone-free", async ({ page }) => {
  await workspace(page); await add(page).click(); const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label("Service / Transaction")).fill("Fictional Month Transaction");
  await dialog.getByLabel(label("Month")).fill("2026-13");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(dialog.getByLabel(label("Month"))).toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel(label("Month")).fill("2024-02");
  await dialog.getByLabel(label("Target Processing Days")).fill("2");
  await dialog.getByLabel(label("Actual Days")).fill("10");
  await expect(dialog.getByLabel(label("Status"))).toHaveValue("Under Review");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await search(page).fill("Fictional Month Transaction"); await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("2024-02"); await expect(rows(page).first()).toContainText("Under Review");
  await page.getByRole("button", { name: /^Edit ARTA Fictional Month Transaction/ }).click();
  await page.getByRole("dialog").getByLabel(label("Month")).fill("");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(rows(page).first()).not.toContainText("2024-02"); await expect(rows(page).first()).toContainText("Under Review");
});
test("ARTA loading and sanitized error/retry states reuse the approved components", async ({ page }) => {
  await workspace(page, {}, "?loading"); await expect(page.getByLabel("Loading ARTA records")).toBeVisible();
  expect(await page.content()).not.toContain("Demonstration Transaction 01");
  await page.goto("/arta?error");
  await expect(page.getByRole("alert")).toContainText("ARTA records unavailable");
  expect(await page.content()).not.toContain("Demonstration Transaction 01");
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(rows(page)).toHaveCount(10);
});
test("ARTA day comparisons and reporting months never auto-classify compliance", async ({ page }) => {
  await workspace(page); await add(page).click(); const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label("Service / Transaction")).fill("Fictional Day Comparison");
  await dialog.getByLabel(label("Month")).fill("1900-01");
  await dialog.getByLabel(label("Target Processing Days")).fill("10");
  await dialog.getByLabel(label("Actual Days")).fill("2");
  await expect(dialog.getByLabel(label("Status"))).toHaveValue("Under Review");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await search(page).fill("Fictional Day Comparison"); await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("1900-01"); await expect(rows(page)).toContainText("Under Review");
  await page.getByRole("button", { name: /^Edit ARTA Fictional Day Comparison/ }).click();
  await page.getByRole("dialog").getByLabel(label("Month")).fill("2099-12");
  await page.getByRole("dialog").getByLabel(label("Target Processing Days")).fill("2");
  await page.getByRole("dialog").getByLabel(label("Actual Days")).fill("10");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(rows(page)).toContainText("2099-12"); await expect(rows(page)).toContainText("Under Review");
  for (const name of ["Calculate compliance", "Approve compliance", "Delete"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
});
test("ARTA text is inert and fictional records are absent from public scripts", async ({ page }) => {
  await workspace(page); const canary = '<img src=x onerror="window.artaCanary=true">';
  await add(page).click(); await page.getByRole("dialog").getByLabel(label("Service / Transaction")).fill(canary);
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await search(page).fill(canary); await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button", { name: /^View ARTA details for/ }).click();
  await expect(page.getByRole("dialog").getByText(canary, { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog").locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, "artaCanary"))).toBeUndefined();
  expect(await (await page.request.get("/__r03/script.js")).text()).not.toContain("Demonstration Transaction 01");
});
for (const width of [375, 768]) test(`ARTA responsive controls and keyboard focus stay usable at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 812 }); await workspace(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const tableRegion = page.getByRole("region", { name: /ARTA demonstration records table/ });
  await tableRegion.focus(); await expect(tableRegion).toBeFocused();
  await add(page).focus(); await page.keyboard.press("Enter"); const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(label("Service / Transaction"))).toBeFocused();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    await expect.poll(() => dialog.evaluate(node => node.contains(document.activeElement))).toBe(true);
  }
  const box = await dialog.boundingBox(); expect(box!.width).toBeLessThanOrEqual(width);
  await page.keyboard.press("Escape"); await expect(add(page)).toBeFocused();
});

import { isFixtureScriptChunk } from "./support/requests";
import { test as base, expect, type Page } from "@playwright/test";

const origin = "http://127.0.0.1:4318";
const label = (name: string) => new RegExp(`^${name}(?:\\s*\\(required\\))?$`);
const test = base.extend<{ offlineLivelihood: void }>({ offlineLivelihood: [async ({ context, request }, use) => {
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
  await login(page, scenario); await page.goto("/programs/livelihood" + query);
}
const rows = (page: Page) => page.locator("tbody tr");
const add = (page: Page) => page.getByRole("button", { name: "Add Livelihood application (demo)", exact: true });
const search = (page: Page) => page.getByLabel("Search Livelihood demonstration records");
const edit = (page: Page, number: number) => page.getByRole("button", { name: `Edit Livelihood Demonstration Applicant ${String(number).padStart(2, "0")} · demo-livelihood-${number}`, exact: true });
const detail = (page: Page, number: number) => page.getByRole("button", { name: `View Livelihood details for Demonstration Applicant ${String(number).padStart(2, "0")} · demo-livelihood-${number}`, exact: true });

test("Livelihood table boots with five PDF columns and explicit temporary-data notice", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await workspace(page);
  await expect(page.getByRole("heading", { name: "Livelihood Applications" })).toBeVisible();
  await expect(page.getByLabel("Livelihood demonstration data notice")).toContainText("24 fictional records");
  for (const name of ["Applicant Name", "Project Type", "Date Filed", "Assistance Amount", "Status"]) await expect(page.getByRole("button", { name: `Sort by ${name}`, exact: true })).toBeVisible();
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toBeVisible();
  for (const name of ["Delete", "Import", "Export"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("Livelihood pagination and name/assistanceAmount sorting work without decimal conversion", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible(); await expect(rows(page).first()).toContainText("Applicant 11");
  await page.getByRole("button", { name: "Next", exact: true }).click(); await expect(rows(page)).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await page.getByLabel("Rows per page").selectOption("20"); await expect(rows(page)).toHaveCount(20);
  const sort = page.getByRole("button", { name: "Sort by Applicant Name", exact: true });
  await sort.click(); await sort.click(); await expect(rows(page).first()).toContainText("Applicant 24");
  await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
  const assistanceAmount = page.getByRole("button", { name: "Sort by Assistance Amount", exact: true });
  await assistanceAmount.click(); await expect(rows(page).first()).toContainText("Applicant 01");
  await expect(rows(page).nth(1).locator("td").nth(3)).toHaveText("0.00");
  await assistanceAmount.click(); await expect(rows(page).first().locator("td").nth(3)).toHaveText("100.00");
});
test("Livelihood search covers every field, combines with status and resets pagination", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await search(page).fill("2026-02-15"); await expect(page.getByRole("status")).toContainText("of 12 records");
  await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await page.getByLabel("Status", { exact: true }).selectOption("Pending"); await expect(rows(page)).toHaveCount(3);
  await search(page).fill("no matching fictional applicant"); await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click(); await expect(search(page)).toBeFocused(); await expect(rows(page)).toHaveCount(6);
  await page.getByLabel("Status", { exact: true }).selectOption("");
  for (const term of ["applicant 24", "project type c", "9.99", "approved"]) {
    await search(page).fill(term); await expect(page.getByRole("status")).not.toHaveText("0 records");
    await expect(page.getByText("Updating results…", { exact: true })).toHaveCount(0);
    await expect(rows(page).first()).toContainText(new RegExp(term.replace(".", "\\."), "i"));
  }
});
test("Livelihood detail groups fields, shows missing values and returns keyboard focus", async ({ page }) => {
  await workspace(page); const trigger = detail(page, 1); await trigger.focus(); await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Livelihood record · Demonstration Applicant 01");
  await expect(dialog.getByRole("heading", { name: "Livelihood record · Demonstration Applicant 01" })).toBeFocused();
  for (const name of ["Applicant information", "Application information"]) await expect(dialog.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(dialog.getByText("Not provided", { exact: true })).toHaveCount(3);
  await page.keyboard.press("Escape"); await expect(trigger).toBeFocused();
  await detail(page, 4).click(); await expect(page.getByRole("dialog").getByText("0.00", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to records", exact: true }).click(); await expect(detail(page, 4)).toBeFocused();
});
test("Livelihood detail preserves search, filter, sort and page size", async ({ page }) => {
  await workspace(page); await search(page).fill("2026-02-15");
  await page.getByLabel("Status", { exact: true }).selectOption("Released");
  await expect(rows(page)).toHaveCount(3);
  await page.getByLabel("Rows per page").selectOption("20");
  const sort = page.getByRole("button", { name: "Sort by Applicant Name", exact: true }); await sort.click(); await sort.click();
  await detail(page, 24).click(); await page.getByRole("button", { name: "Back to records", exact: true }).click();
  await expect(search(page)).toHaveValue("2026-02-15"); await expect(page.getByLabel("Status", { exact: true })).toHaveValue("Released");
  await expect(page.getByLabel("Rows per page")).toHaveValue("20"); await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toContainText("Applicant 24"); await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
});
test("Livelihood Create validates inline and saves only to this mounted workspace", async ({ page }) => {
  await workspace(page); const requests: string[] = [];
  page.on("request", request => { if (request.resourceType() !== "font" && !isFixtureScriptChunk(request)) requests.push(request.url()); });
  await add(page).click(); const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/provisionally required/)).toBeVisible();
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  const applicant = dialog.getByLabel(label("Applicant Name")); await expect(applicant).toBeFocused(); await expect(applicant).toHaveAttribute("aria-invalid", "true");
  await applicant.fill("Fictional New Applicant"); await dialog.getByLabel(label("Assistance Amount")).fill("1.001");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(dialog.getByLabel(label("Assistance Amount"))).toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel(label("Assistance Amount")).fill("0.00");
  await expect(dialog.getByLabel(label("Status"))).toHaveValue("Pending");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(dialog).toHaveCount(0); await expect(add(page)).toBeFocused();
  await expect(page.getByLabel("Livelihood demonstration data notice")).toContainText("25 fictional records");
  await search(page).fill("Fictional New Applicant"); await expect(rows(page)).toHaveCount(1); await expect(rows(page)).toContainText("0.00");
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  await page.reload(); await expect(page.getByLabel("Livelihood demonstration data notice")).toContainText("24 fictional records");
});
test("Livelihood duplicate-submit guard prevents double save but permits separate same-name applications", async ({ page }) => {
  await workspace(page);
  for (const count of [25, 26]) {
    await add(page).click(); await page.getByRole("dialog").getByLabel(label("Applicant Name")).fill("Fictional Repeated Applicant");
    await page.locator('[role="dialog"] form').evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByLabel("Livelihood demonstration data notice")).toContainText(`${count} fictional records`);
  }
  await search(page).fill("Fictional Repeated Applicant"); await expect(rows(page)).toHaveCount(2);
});
test("Livelihood Edit prepopulates all fields and preserves pagination after saving", async ({ page }) => {
  await workspace(page); await page.getByRole("button", { name: "Next", exact: true }).click();
  const trigger = edit(page, 11); await trigger.click(); const dialog = page.getByRole("dialog");
  for (const [name, value] of Object.entries({ "Applicant Name": "Demonstration Applicant 11", "Project Type": "Fictional Project Type B", "Date Filed": "2026-01-15", "Assistance Amount": "100.00", "Status": "Approved" })) await expect(dialog.getByLabel(label(name))).toHaveValue(value);
  await dialog.getByLabel(label("Project Type")).fill("Fictional Updated Project Type"); await dialog.getByLabel(label("Assistance Amount")).fill("999999999999.99");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused(); await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  await expect(rows(page).first()).toContainText("Fictional Updated Project Type"); await expect(rows(page).first()).toContainText("999999999999.99");
});
test("Livelihood edits preserve filters and restore focus when an edited row leaves the result", async ({ page }) => {
  await workspace(page); await search(page).fill("applicant 24"); await page.getByLabel("Status", { exact: true }).selectOption("Released");
  await expect(rows(page)).toHaveCount(1); await edit(page, 24).click();
  await page.getByRole("dialog").getByLabel(label("Status")).selectOption("Pending");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("applicant 24"); await expect(page.getByLabel("Status", { exact: true })).toHaveValue("Released");
  await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
});
test("Livelihood Cancel/Escape protect unsaved changes and restore focus", async ({ page }) => {
  await workspace(page); const trigger = add(page); await trigger.click();
  await page.getByRole("dialog").getByLabel(label("Applicant Name")).fill("Fictional Unsaved Applicant"); await page.keyboard.press("Escape");
  const confirmation = page.getByRole("alertdialog"); await expect(confirmation).toHaveAccessibleName("Discard unsaved changes?");
  await expect(confirmation.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await confirmation.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByRole("dialog").getByLabel(label("Applicant Name"))).toHaveValue("Fictional Unsaved Applicant");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(trigger).toBeFocused();
  await expect(page.getByLabel("Livelihood demonstration data notice")).toContainText("24 fictional records");
  await trigger.click(); await expect(page.getByRole("dialog").getByLabel(label("Applicant Name"))).toHaveValue("");
});
test("Livelihood anonymous and cross-program access disclose no record payload", async ({ page }) => {
  await page.goto("/programs/livelihood"); await expect(page).toHaveURL(origin + "/login?next=%2Fprograms%2Flivelihood");
  expect(await page.content()).not.toContain('id="r03-livelihood-records"');
  await login(page, { role: "STAFF", assignedTupad: true });
  await page.goto("/programs/tupad"); await expect(page.getByRole("table")).toBeVisible();
  await page.goto("/programs/livelihood"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain("Demonstration Applicant");
  expect(await page.content()).not.toContain('id="r03-livelihood-records"');
});
test("Livelihood VIEWER sees records without mutations; Livelihood assignment does not grant TUPAD", async ({ page }) => {
  await workspace(page, { role: "VIEWER", assignedLivelihood: true }); await expect(rows(page)).toHaveCount(10);
  await expect(add(page)).toHaveCount(0); await expect(page.getByRole("button", { name: /^Edit Livelihood/ })).toHaveCount(0);
  await detail(page, 1).click(); await expect(page.getByRole("dialog")).toBeVisible();
  await page.goto("/programs/tupad"); await expect(page).toHaveURL(origin + "/access-denied");
});
test("Livelihood revoked SUPER_ADMIN grants are enforced independently", async ({ page }) => {
  await workspace(page, { noLivelihoodCreate: true, noLivelihoodUpdate: true });
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toHaveCount(0); await expect(edit(page, 1)).toHaveCount(0);
  await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { noLivelihood: true } });
  await page.goto("/programs/livelihood"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain('id="r03-livelihood-records"');
});
test("Livelihood disabled account is denied before records are rendered", async ({ page }) => {
  await login(page); await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { disabled: true } });
  await page.goto("/programs/livelihood"); await expect(page).toHaveURL(/\/login\?next=%2Fprograms%2Flivelihood&reason=access$/);
  expect(await page.content()).not.toContain('id="r03-livelihood-records"');
});
test("Livelihood initial empty state still allows authorized synthetic creation", async ({ page }) => {
  await workspace(page, {}, "?empty"); await expect(page.getByRole("heading", { name: "No Livelihood demonstration records" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await add(page).click(); await page.getByRole("dialog").getByLabel(label("Applicant Name")).fill("Fictional First Applicant");
  await page.getByRole("button", { name: "Save record", exact: true }).click(); await expect(rows(page)).toHaveCount(1);
});
test("Livelihood Date Filed remains date-only, optional and independent from release status", async ({ page }) => {
  await workspace(page); await add(page).click(); const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label("Applicant Name")).fill("Fictional Date Applicant");
  await dialog.getByLabel(label("Date Filed")).fill("2024-02-29");
  await dialog.getByLabel(label("Assistance Amount")).fill("25.50");
  await expect(dialog.getByLabel(label("Status"))).toHaveValue("Pending");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await search(page).fill("Fictional Date Applicant"); await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("2024-02-29"); await expect(rows(page).first()).toContainText("25.50");
  await expect(rows(page).first()).toContainText("Pending");
  await page.getByRole("button", { name: /^Edit Livelihood Fictional Date Applicant/ }).click();
  await page.getByRole("dialog").getByLabel(label("Date Filed")).fill("");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(rows(page).first()).not.toContainText("2024-02-29");
  await expect(rows(page).first()).toContainText("Pending");
});
test("Livelihood loading and sanitized error/retry states reuse the approved components", async ({ page }) => {
  await workspace(page, {}, "?loading"); await expect(page.getByLabel("Loading Livelihood records")).toBeVisible();
  expect(await page.content()).not.toContain("Demonstration Applicant 01");
  await page.goto("/programs/livelihood?error");
  await expect(page.getByRole("alert")).toContainText("Livelihood records unavailable");
  expect(await page.content()).not.toContain("Demonstration Applicant 01");
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(rows(page)).toHaveCount(10);
});
for (const width of [375, 768]) test(`Livelihood responsive controls and keyboard focus stay usable at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 812 }); await workspace(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const tableRegion = page.getByRole("region", { name: /Livelihood demonstration records table/ });
  await tableRegion.focus(); await expect(tableRegion).toBeFocused();
  await add(page).focus(); await page.keyboard.press("Enter"); const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(label("Applicant Name"))).toBeFocused();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    await expect.poll(() => dialog.evaluate(node => node.contains(document.activeElement))).toBe(true);
  }
  const box = await dialog.boundingBox(); expect(box!.width).toBeLessThanOrEqual(width);
  await page.keyboard.press("Escape"); await expect(add(page)).toBeFocused();
});

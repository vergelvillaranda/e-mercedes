import { isFixtureScriptChunk } from "./support/requests";
import { test as base, expect, type Page } from "@playwright/test";

const origin = "http://127.0.0.1:4318";
const label = (name: string) => new RegExp(`^${name}(?:\\s*\\(required\\))?$`);
const test = base.extend<{ offlineSpes: void }>({ offlineSpes: [async ({ context, request }, use) => {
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
  await login(page, scenario); await page.goto("/programs/spes" + query);
}
const rows = (page: Page) => page.locator("tbody tr");
const add = (page: Page) => page.getByRole("button", { name: "Add SPES application (demo)", exact: true });
const search = (page: Page) => page.getByLabel("Search SPES demonstration records");
const edit = (page: Page, number: number) => page.getByRole("button", { name: `Edit SPES Demonstration Student ${String(number).padStart(2, "0")} · demo-spes-${number}`, exact: true });
const detail = (page: Page, number: number) => page.getByRole("button", { name: `View SPES details for Demonstration Student ${String(number).padStart(2, "0")} · demo-spes-${number}`, exact: true });

test("SPES table boots with five PDF columns and explicit temporary-data notice", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await workspace(page);
  await expect(page.getByRole("heading", { name: "SPES Applications" })).toBeVisible();
  await expect(page.getByLabel("SPES demonstration data notice")).toContainText("24 fictional records");
  for (const name of ["Student Name", "School", "Assigned Employer", "Allowance", "Application Status"]) await expect(page.getByRole("button", { name: `Sort by ${name}`, exact: true })).toBeVisible();
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toBeVisible();
  for (const name of ["Delete", "Import", "Export"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("SPES pagination and name/allowance sorting work without decimal conversion", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible(); await expect(rows(page).first()).toContainText("Student 11");
  await page.getByRole("button", { name: "Next", exact: true }).click(); await expect(rows(page)).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await page.getByLabel("Rows per page").selectOption("20"); await expect(rows(page)).toHaveCount(20);
  const sort = page.getByRole("button", { name: "Sort by Student Name", exact: true });
  await sort.click(); await sort.click(); await expect(rows(page).first()).toContainText("Student 24");
  await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
  const allowance = page.getByRole("button", { name: "Sort by Allowance", exact: true });
  await allowance.click(); await expect(rows(page).first()).toContainText("Student 01");
  await expect(rows(page).nth(1).locator("td").nth(3)).toHaveText("0.00");
  await allowance.click(); await expect(rows(page).first().locator("td").nth(3)).toHaveText("100.00");
});
test("SPES search covers every field, combines with status and resets pagination", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await search(page).fill("employer b"); await expect(page.getByRole("status")).toContainText("of 12 records");
  await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await page.getByLabel("Application Status", { exact: true }).selectOption("Applied"); await expect(rows(page)).toHaveCount(3);
  await search(page).fill("no matching fictional student"); await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click(); await expect(search(page)).toBeFocused(); await expect(rows(page)).toHaveCount(6);
  await page.getByLabel("Application Status", { exact: true }).selectOption("");
  for (const term of ["student 24", "school c", "9.99", "deployed"]) {
    await search(page).fill(term); await expect(page.getByRole("status")).not.toHaveText("0 records");
    await expect(page.getByText("Updating results…", { exact: true })).toHaveCount(0);
    await expect(rows(page).first()).toContainText(new RegExp(term.replace(".", "\\."), "i"));
  }
});
test("SPES detail groups fields, shows missing values and returns keyboard focus", async ({ page }) => {
  await workspace(page); const trigger = detail(page, 1); await trigger.focus(); await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("SPES record · Demonstration Student 01");
  await expect(dialog.getByRole("heading", { name: "SPES record · Demonstration Student 01" })).toBeFocused();
  for (const name of ["Student information", "Application information"]) await expect(dialog.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(dialog.getByText("Not provided", { exact: true })).toHaveCount(3);
  await page.keyboard.press("Escape"); await expect(trigger).toBeFocused();
  await detail(page, 4).click(); await expect(page.getByRole("dialog").getByText("0.00", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to records", exact: true }).click(); await expect(detail(page, 4)).toBeFocused();
});
test("SPES detail preserves search, filter, sort and page size", async ({ page }) => {
  await workspace(page); await search(page).fill("employer b");
  await page.getByLabel("Application Status", { exact: true }).selectOption("Completed");
  await expect(rows(page)).toHaveCount(3);
  await page.getByLabel("Rows per page").selectOption("20");
  const sort = page.getByRole("button", { name: "Sort by Student Name", exact: true }); await sort.click(); await sort.click();
  await detail(page, 24).click(); await page.getByRole("button", { name: "Back to records", exact: true }).click();
  await expect(search(page)).toHaveValue("employer b"); await expect(page.getByLabel("Application Status", { exact: true })).toHaveValue("Completed");
  await expect(page.getByLabel("Rows per page")).toHaveValue("20"); await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toContainText("Student 24"); await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
});
test("SPES Create validates inline and saves only to this mounted workspace", async ({ page }) => {
  await workspace(page); const requests: string[] = [];
  page.on("request", request => { if (request.resourceType() !== "font" && !isFixtureScriptChunk(request)) requests.push(request.url()); });
  await add(page).click(); const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/provisionally required/)).toBeVisible();
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  const student = dialog.getByLabel(label("Student Name")); await expect(student).toBeFocused(); await expect(student).toHaveAttribute("aria-invalid", "true");
  await student.fill("Fictional New Student"); await dialog.getByLabel(label("Allowance")).fill("1.001");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(dialog.getByLabel(label("Allowance"))).toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel(label("Allowance")).fill("0.00");
  await expect(dialog.getByLabel(label("Application Status"))).toHaveValue("Applied");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(dialog).toHaveCount(0); await expect(add(page)).toBeFocused();
  await expect(page.getByLabel("SPES demonstration data notice")).toContainText("25 fictional records");
  await search(page).fill("Fictional New Student"); await expect(rows(page)).toHaveCount(1); await expect(rows(page)).toContainText("0.00");
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  await page.reload(); await expect(page.getByLabel("SPES demonstration data notice")).toContainText("24 fictional records");
});
test("SPES duplicate-submit guard prevents double save but permits separate same-name applications", async ({ page }) => {
  await workspace(page);
  for (const count of [25, 26]) {
    await add(page).click(); await page.getByRole("dialog").getByLabel(label("Student Name")).fill("Fictional Repeated Student");
    await page.locator('[role="dialog"] form').evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByLabel("SPES demonstration data notice")).toContainText(`${count} fictional records`);
  }
  await search(page).fill("Fictional Repeated Student"); await expect(rows(page)).toHaveCount(2);
});
test("SPES Edit prepopulates all fields and preserves pagination after saving", async ({ page }) => {
  await workspace(page); await page.getByRole("button", { name: "Next", exact: true }).click();
  const trigger = edit(page, 11); await trigger.click(); const dialog = page.getByRole("dialog");
  for (const [name, value] of Object.entries({ "Student Name": "Demonstration Student 11", School: "Fictional School B", "Assigned Employer": "Fictional Employer A", Allowance: "100.00", "Application Status": "Deployed" })) await expect(dialog.getByLabel(label(name))).toHaveValue(value);
  await dialog.getByLabel(label("School")).fill("Fictional Updated School"); await dialog.getByLabel(label("Allowance")).fill("999999999999.99");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused(); await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  await expect(rows(page).first()).toContainText("Fictional Updated School"); await expect(rows(page).first()).toContainText("999999999999.99");
});
test("SPES edits preserve filters and restore focus when an edited row leaves the result", async ({ page }) => {
  await workspace(page); await search(page).fill("student 24"); await page.getByLabel("Application Status", { exact: true }).selectOption("Completed");
  await expect(rows(page)).toHaveCount(1); await edit(page, 24).click();
  await page.getByRole("dialog").getByLabel(label("Application Status")).selectOption("Applied");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("student 24"); await expect(page.getByLabel("Application Status", { exact: true })).toHaveValue("Completed");
  await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
});
test("SPES Cancel/Escape protect unsaved changes and restore focus", async ({ page }) => {
  await workspace(page); const trigger = add(page); await trigger.click();
  await page.getByRole("dialog").getByLabel(label("Student Name")).fill("Fictional Unsaved Student"); await page.keyboard.press("Escape");
  const confirmation = page.getByRole("alertdialog"); await expect(confirmation).toHaveAccessibleName("Discard unsaved changes?");
  await expect(confirmation.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await confirmation.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByRole("dialog").getByLabel(label("Student Name"))).toHaveValue("Fictional Unsaved Student");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(trigger).toBeFocused();
  await expect(page.getByLabel("SPES demonstration data notice")).toContainText("24 fictional records");
  await trigger.click(); await expect(page.getByRole("dialog").getByLabel(label("Student Name"))).toHaveValue("");
});
test("SPES anonymous and cross-program access disclose no record payload", async ({ page }) => {
  await page.goto("/programs/spes"); await expect(page).toHaveURL(origin + "/login?next=%2Fprograms%2Fspes");
  expect(await page.content()).not.toContain('id="r03-spes-records"');
  await login(page, { role: "STAFF", assignedTupad: true });
  await page.goto("/programs/tupad"); await expect(page.getByRole("table")).toBeVisible();
  await page.goto("/programs/spes"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain("Demonstration Student");
  expect(await page.content()).not.toContain('id="r03-spes-records"');
});
test("SPES VIEWER sees records without mutations; SPES assignment does not grant TUPAD", async ({ page }) => {
  await workspace(page, { role: "VIEWER", assignedSpes: true }); await expect(rows(page)).toHaveCount(10);
  await expect(add(page)).toHaveCount(0); await expect(page.getByRole("button", { name: /^Edit SPES/ })).toHaveCount(0);
  await detail(page, 1).click(); await expect(page.getByRole("dialog")).toBeVisible();
  await page.goto("/programs/tupad"); await expect(page).toHaveURL(origin + "/access-denied");
});
test("SPES revoked SUPER_ADMIN grants are enforced independently", async ({ page }) => {
  await workspace(page, { noSpesCreate: true, noSpesUpdate: true });
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toHaveCount(0); await expect(edit(page, 1)).toHaveCount(0);
  await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { noSpes: true } });
  await page.goto("/programs/spes"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain('id="r03-spes-records"');
});
test("SPES disabled account is denied before records are rendered", async ({ page }) => {
  await login(page); await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { disabled: true } });
  await page.goto("/programs/spes"); await expect(page).toHaveURL(/\/login\?next=%2Fprograms%2Fspes&reason=access$/);
  expect(await page.content()).not.toContain('id="r03-spes-records"');
});
test("SPES initial empty state still allows authorized synthetic creation", async ({ page }) => {
  await workspace(page, {}, "?empty"); await expect(page.getByRole("heading", { name: "No SPES demonstration records" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await add(page).click(); await page.getByRole("dialog").getByLabel(label("Student Name")).fill("Fictional First Student");
  await page.getByRole("button", { name: "Save record", exact: true }).click(); await expect(rows(page)).toHaveCount(1);
});
for (const width of [375, 768]) test(`SPES responsive controls and keyboard focus stay usable at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 812 }); await workspace(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const tableRegion = page.getByRole("region", { name: /SPES demonstration records table/ });
  await tableRegion.focus(); await expect(tableRegion).toBeFocused();
  await add(page).focus(); await page.keyboard.press("Enter"); const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(label("Student Name"))).toBeFocused();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    await expect.poll(() => dialog.evaluate(node => node.contains(document.activeElement))).toBe(true);
  }
  const box = await dialog.boundingBox(); expect(box!.width).toBeLessThanOrEqual(width);
  await page.keyboard.press("Escape"); await expect(add(page)).toBeFocused();
});

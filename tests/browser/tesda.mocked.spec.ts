import { isFixtureScriptChunk } from "./support/requests";
import { test as base, expect, type Page } from "@playwright/test";

const origin = "http://127.0.0.1:4318";
const label = (name: string) => new RegExp(`^${name}(?:\\s*\\(required\\))?$`);
const test = base.extend<{ offlineTesda: void }>({ offlineTesda: [async ({ context, request }, use) => {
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
  await login(page, scenario); await page.goto("/programs/tesda" + query);
}
const rows = (page: Page) => page.locator("tbody tr");
const add = (page: Page) => page.getByRole("button", { name: "Add TESDA training record (demo)", exact: true });
const search = (page: Page) => page.getByLabel("Search TESDA demonstration records");
const edit = (page: Page, number: number) => page.getByRole("button", { name: `Edit TESDA Demonstration Trainee ${String(number).padStart(2, "0")} · demo-tesda-${number}`, exact: true });
const detail = (page: Page, number: number) => page.getByRole("button", { name: `View TESDA details for Demonstration Trainee ${String(number).padStart(2, "0")} · demo-tesda-${number}`, exact: true });

test("TESDA table boots with five PDF columns and explicit temporary-data notice", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await workspace(page);
  await expect(page.getByRole("heading", { name: "TESDA Training" })).toBeVisible();
  await expect(page.getByLabel("TESDA demonstration data notice")).toContainText("24 fictional records");
  for (const name of ["Trainee Name", "Course", "Training Provider", "Schedule", "Status"]) await expect(page.getByRole("button", { name: `Sort by ${name}`, exact: true })).toBeVisible();
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toBeVisible();
  for (const name of ["Delete", "Import", "Export"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("TESDA pagination and name/schedule text sorting work", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible(); await expect(rows(page).first()).toContainText("Trainee 11");
  await page.getByRole("button", { name: "Next", exact: true }).click(); await expect(rows(page)).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await page.getByLabel("Rows per page").selectOption("20"); await expect(rows(page)).toHaveCount(20);
  const sort = page.getByRole("button", { name: "Sort by Trainee Name", exact: true });
  await sort.click(); await sort.click(); await expect(rows(page).first()).toContainText("Trainee 24");
  await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
  const schedule = page.getByRole("button", { name: "Sort by Schedule", exact: true });
  await schedule.click(); await expect(rows(page).first()).toContainText("Trainee 01");
  await expect(rows(page).nth(1).locator("td").nth(3)).toHaveText("DEMO-SCHEDULE-0002");
  await schedule.click(); await expect(rows(page).first().locator("td").nth(3)).toHaveText("DEMO-SCHEDULE-0024");
});
test("TESDA search covers every field, combines with status and resets pagination", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await search(page).fill("provider b"); await expect(page.getByRole("status")).toContainText("of 12 records");
  await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await page.getByLabel("Status", { exact: true }).selectOption("Enrolled"); await expect(rows(page)).toHaveCount(3);
  await search(page).fill("no matching fictional trainee"); await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click(); await expect(search(page)).toBeFocused(); await expect(rows(page)).toHaveCount(6);
  await page.getByLabel("Status", { exact: true }).selectOption("");
  for (const term of ["trainee 24", "course c", "DEMO-SCHEDULE-0024", "completed"]) {
    await search(page).fill(term); await expect(page.getByRole("status")).not.toHaveText("0 records");
    await expect(page.getByText("Updating results…", { exact: true })).toHaveCount(0);
    await expect(rows(page).first()).toContainText(new RegExp(term.replace(".", "\\."), "i"));
  }
});
test("TESDA detail groups fields, shows missing values and returns keyboard focus", async ({ page }) => {
  await workspace(page); const trigger = detail(page, 1); await trigger.focus(); await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("TESDA record · Demonstration Trainee 01");
  await expect(dialog.getByRole("heading", { name: "TESDA record · Demonstration Trainee 01" })).toBeFocused();
  for (const name of ["Trainee information", "Training information"]) await expect(dialog.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(dialog.getByText("Not provided", { exact: true })).toHaveCount(3);
  await page.keyboard.press("Escape"); await expect(trigger).toBeFocused();
  await detail(page, 4).click(); await expect(page.getByRole("dialog").getByText("DEMO-SCHEDULE-0004", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to records", exact: true }).click(); await expect(detail(page, 4)).toBeFocused();
});
test("TESDA detail preserves search, filter, sort and page size", async ({ page }) => {
  await workspace(page); await search(page).fill("provider b");
  await page.getByLabel("Status", { exact: true }).selectOption("Certified");
  await expect(rows(page)).toHaveCount(3);
  await page.getByLabel("Rows per page").selectOption("20");
  const sort = page.getByRole("button", { name: "Sort by Trainee Name", exact: true }); await sort.click(); await sort.click();
  await detail(page, 24).click(); await page.getByRole("button", { name: "Back to records", exact: true }).click();
  await expect(search(page)).toHaveValue("provider b"); await expect(page.getByLabel("Status", { exact: true })).toHaveValue("Certified");
  await expect(page.getByLabel("Rows per page")).toHaveValue("20"); await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toContainText("Trainee 24"); await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
});
test("TESDA Create validates inline and saves only to this mounted workspace", async ({ page }) => {
  await workspace(page); const requests: string[] = [];
  page.on("request", request => { if (request.resourceType() !== "font" && !isFixtureScriptChunk(request)) requests.push(request.url()); });
  await add(page).click(); const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/provisionally required/)).toBeVisible();
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  const trainee = dialog.getByLabel(label("Trainee Name")); await expect(trainee).toBeFocused(); await expect(trainee).toHaveAttribute("aria-invalid", "true");
  await trainee.fill("Fictional New Trainee"); await dialog.getByLabel(label("Schedule")).fill("Dates to be confirmed");
  await expect(dialog.getByLabel(label("Status"))).toHaveValue("Enrolled");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(dialog).toHaveCount(0); await expect(add(page)).toBeFocused();
  await expect(page.getByLabel("TESDA demonstration data notice")).toContainText("25 fictional records");
  await search(page).fill("Fictional New Trainee"); await expect(rows(page)).toHaveCount(1); await expect(rows(page)).toContainText("Dates to be confirmed");
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  await page.reload(); await expect(page.getByLabel("TESDA demonstration data notice")).toContainText("24 fictional records");
});
test("TESDA duplicate-submit guard prevents double save but permits separate same-name applications", async ({ page }) => {
  await workspace(page);
  for (const count of [25, 26]) {
    await add(page).click(); await page.getByRole("dialog").getByLabel(label("Trainee Name")).fill("Fictional Repeated Trainee");
    await page.locator('[role="dialog"] form').evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByLabel("TESDA demonstration data notice")).toContainText(`${count} fictional records`);
  }
  await search(page).fill("Fictional Repeated Trainee"); await expect(rows(page)).toHaveCount(2);
});
test("TESDA Edit prepopulates all fields and preserves pagination after saving", async ({ page }) => {
  await workspace(page); await page.getByRole("button", { name: "Next", exact: true }).click();
  const trigger = edit(page, 11); await trigger.click(); const dialog = page.getByRole("dialog");
  for (const [name, value] of Object.entries({ "Trainee Name": "Demonstration Trainee 11", "Course": "Fictional Course B", "Training Provider": "Fictional Provider A", Schedule: "DEMO-SCHEDULE-0011", "Status": "Completed" })) await expect(dialog.getByLabel(label(name))).toHaveValue(value);
  await dialog.getByLabel(label("Course")).fill("Fictional Updated Course"); await dialog.getByLabel(label("Schedule")).fill("09:00–12:00 · provisional");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused(); await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  await expect(rows(page).first()).toContainText("Fictional Updated Course"); await expect(rows(page).first()).toContainText("09:00–12:00 · provisional");
});
test("TESDA edits preserve filters and restore focus when an edited row leaves the result", async ({ page }) => {
  await workspace(page); await search(page).fill("trainee 24"); await page.getByLabel("Status", { exact: true }).selectOption("Certified");
  await expect(rows(page)).toHaveCount(1); await edit(page, 24).click();
  await page.getByRole("dialog").getByLabel(label("Status")).selectOption("Enrolled");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("trainee 24"); await expect(page.getByLabel("Status", { exact: true })).toHaveValue("Certified");
  await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
});
test("TESDA Cancel/Escape protect unsaved changes and restore focus", async ({ page }) => {
  await workspace(page); const trigger = add(page); await trigger.click();
  await page.getByRole("dialog").getByLabel(label("Trainee Name")).fill("Fictional Unsaved Trainee"); await page.keyboard.press("Escape");
  const confirmation = page.getByRole("alertdialog"); await expect(confirmation).toHaveAccessibleName("Discard unsaved changes?");
  await expect(confirmation.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await confirmation.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByRole("dialog").getByLabel(label("Trainee Name"))).toHaveValue("Fictional Unsaved Trainee");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(trigger).toBeFocused();
  await expect(page.getByLabel("TESDA demonstration data notice")).toContainText("24 fictional records");
  await trigger.click(); await expect(page.getByRole("dialog").getByLabel(label("Trainee Name"))).toHaveValue("");
});
test("TESDA anonymous and cross-program access disclose no record payload", async ({ page }) => {
  await page.goto("/programs/tesda"); await expect(page).toHaveURL(origin + "/login?next=%2Fprograms%2Ftesda");
  expect(await page.content()).not.toContain('id="r03-tesda-records"');
  await login(page, { role: "STAFF", assignedTupad: true });
  await page.goto("/programs/tupad"); await expect(page.getByRole("table")).toBeVisible();
  await page.goto("/programs/tesda"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain("Demonstration Trainee");
  expect(await page.content()).not.toContain('id="r03-tesda-records"');
});
test("TESDA VIEWER sees records without mutations; TESDA assignment does not grant TUPAD", async ({ page }) => {
  await workspace(page, { role: "VIEWER", assignedTesda: true }); await expect(rows(page)).toHaveCount(10);
  await expect(add(page)).toHaveCount(0); await expect(page.getByRole("button", { name: /^Edit TESDA/ })).toHaveCount(0);
  await detail(page, 1).click(); await expect(page.getByRole("dialog")).toBeVisible();
  await page.goto("/programs/tupad"); await expect(page).toHaveURL(origin + "/access-denied");
});
test("TESDA revoked SUPER_ADMIN grants are enforced independently", async ({ page }) => {
  await workspace(page, { noTesdaCreate: true, noTesdaUpdate: true });
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toHaveCount(0); await expect(edit(page, 1)).toHaveCount(0);
  await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { noTesda: true } });
  await page.goto("/programs/tesda"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain('id="r03-tesda-records"');
});
test("TESDA disabled account is denied before records are rendered", async ({ page }) => {
  await login(page); await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { disabled: true } });
  await page.goto("/programs/tesda"); await expect(page).toHaveURL(/\/login\?next=%2Fprograms%2Ftesda&reason=access$/);
  expect(await page.content()).not.toContain('id="r03-tesda-records"');
});
test("TESDA initial empty state still allows authorized synthetic creation", async ({ page }) => {
  await workspace(page, {}, "?empty"); await expect(page.getByRole("heading", { name: "No TESDA demonstration records" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await add(page).click(); await page.getByRole("dialog").getByLabel(label("Trainee Name")).fill("Fictional First Trainee");
  await page.getByRole("button", { name: "Save record", exact: true }).click(); await expect(rows(page)).toHaveCount(1);
});
test("TESDA loading/error states expose no records and retry restores the synthetic workspace", async ({ page }) => {
  await workspace(page, {}, "?loading"); await expect(page.getByLabel("Loading TESDA records")).toBeVisible();
  expect(await page.content()).not.toContain("DEMO-SCHEDULE-0024");
  await page.goto("/programs/tesda?error"); await expect(page.getByRole("alert")).toContainText("TESDA records unavailable");
  expect(await page.content()).not.toContain("DEMO-SCHEDULE-0024");
  await page.getByRole("button", { name: "Try again", exact: true }).click(); await expect(rows(page)).toHaveCount(10);
});
test("TESDA schedule markup is inert text and synthetic records are absent from public scripts", async ({ page }) => {
  await workspace(page); const script = await page.request.get("/__r03/script.js");
  expect(await script.text()).not.toContain("DEMO-SCHEDULE-0024");
  await add(page).click(); const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label("Trainee Name")).fill("Fictional Markup Trainee");
  const schedule = '<img src=x onerror="throw new Error(123)">';
  await dialog.getByLabel(label("Schedule")).fill(schedule);
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await search(page).fill("Fictional Markup Trainee"); await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).getByText(schedule, { exact: true })).toBeVisible();
  await expect(rows(page).locator("img")).toHaveCount(0);
});
for (const width of [375, 768]) test(`TESDA responsive controls and keyboard focus stay usable at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 812 }); await workspace(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const tableRegion = page.getByRole("region", { name: /TESDA demonstration records table/ });
  await tableRegion.focus(); await expect(tableRegion).toBeFocused();
  await add(page).focus(); await page.keyboard.press("Enter"); const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(label("Trainee Name"))).toBeFocused();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    await expect.poll(() => dialog.evaluate(node => node.contains(document.activeElement))).toBe(true);
  }
  const box = await dialog.boundingBox(); expect(box!.width).toBeLessThanOrEqual(width);
  await page.keyboard.press("Escape"); await expect(add(page)).toBeFocused();
});
test("TESDA Completed stays Completed without certification issuance or automatic calendar effects", async ({ page }) => {
  await workspace(page); await add(page).click(); const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label("Trainee Name")).fill("Fictional Completed Trainee");
  await dialog.getByLabel(label("Schedule")).fill("Tentative: subject to office confirmation");
  await dialog.getByLabel(label("Status")).selectOption("Completed");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await search(page).fill("Fictional Completed Trainee"); await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Completed"); await expect(rows(page)).not.toContainText("Certified");
  await page.getByRole("button", { name: /^View TESDA details for Fictional Completed Trainee/ }).click();
  await expect(page.getByRole("dialog").getByText("Completed", { exact: true })).toHaveCount(2);
  await expect(page.getByRole("button", { name: /issue|download.*certificat/i })).toHaveCount(0);
});

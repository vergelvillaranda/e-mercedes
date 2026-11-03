import { isFixtureScriptChunk } from "./support/requests";
import { test as base, expect, type Page } from "@playwright/test";

const origin = "http://127.0.0.1:4318";
const label = (name: string) => new RegExp(`^${name}(?:\\s*\\(required\\))?$`);
const test = base.extend<{ offlineGip: void }>({ offlineGip: [async ({ context, request }, use) => {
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
  await login(page, scenario); await page.goto("/gip" + query);
}
const rows = (page: Page) => page.locator("tbody tr");
const add = (page: Page) => page.getByRole("button", { name: "Add GIP record (demo)", exact: true });
const search = (page: Page) => page.getByLabel("Search GIP demonstration records");
const edit = (page: Page, number: number) => page.getByRole("button", { name: `Edit GIP Demonstration Intern ${String(number).padStart(2, "0")} · demo-gip-${number}`, exact: true });
const detail = (page: Page, number: number) => page.getByRole("button", { name: `View GIP details for Demonstration Intern ${String(number).padStart(2, "0")} · demo-gip-${number}`, exact: true });

test("GIP table boots with five PDF columns and explicit temporary-data notice", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await workspace(page);
  await expect(page.getByRole("heading", { name: "GIP" })).toBeVisible();
  await expect(page.getByLabel("GIP demonstration data notice")).toContainText("24 fictional records");
  for (const name of ["Intern Name", "Assigned Office", "Start Date", "Monthly Allowance", "Status"]) await expect(page.getByRole("button", { name: `Sort by ${name}`, exact: true })).toBeVisible();
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toBeVisible();
  for (const name of ["Delete", "Import", "Export"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("GIP pagination and name/monthlyAllowance sorting work without decimal conversion", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible(); await expect(rows(page).first()).toContainText("Intern 11");
  await page.getByRole("button", { name: "Next", exact: true }).click(); await expect(rows(page)).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await page.getByLabel("Rows per page").selectOption("20"); await expect(rows(page)).toHaveCount(20);
  const sort = page.getByRole("button", { name: "Sort by Intern Name", exact: true });
  await sort.click(); await sort.click(); await expect(rows(page).first()).toContainText("Intern 24");
  await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
  const monthlyAllowance = page.getByRole("button", { name: "Sort by Monthly Allowance", exact: true });
  await monthlyAllowance.click(); await expect(rows(page).first()).toContainText("Intern 01");
  await expect(rows(page).nth(1).locator("td").nth(3)).toHaveText("0.00");
  await monthlyAllowance.click(); await expect(rows(page).first().locator("td").nth(3)).toHaveText("100.00");
});
test("GIP search covers every field, combines with status and resets pagination", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await search(page).fill("2026-02-15"); await expect(page.getByRole("status")).toContainText("of 12 records");
  await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await page.getByLabel("Status", { exact: true }).selectOption("Onboarding"); await expect(rows(page)).toHaveCount(4);
  await search(page).fill("no matching fictional intern"); await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click(); await expect(search(page)).toBeFocused(); await expect(rows(page)).toHaveCount(8);
  await page.getByLabel("Status", { exact: true }).selectOption("");
  for (const term of ["intern 24", "assigned office c", "9.99", "active"]) {
    await search(page).fill(term); await expect(page.getByRole("status")).not.toHaveText("0 records");
    await expect(page.getByText("Updating results…", { exact: true })).toHaveCount(0);
    await expect(rows(page).first()).toContainText(new RegExp(term.replace(".", "\\."), "i"));
  }
});
test("GIP detail groups fields, shows missing values and returns keyboard focus", async ({ page }) => {
  await workspace(page); const trigger = detail(page, 1); await trigger.focus(); await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("GIP record · Demonstration Intern 01");
  await expect(dialog.getByRole("heading", { name: "GIP record · Demonstration Intern 01" })).toBeFocused();
  for (const name of ["Intern information", "Internship information"]) await expect(dialog.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(dialog.getByText("Not provided", { exact: true })).toHaveCount(3);
  await page.keyboard.press("Escape"); await expect(trigger).toBeFocused();
  await detail(page, 4).click(); await expect(page.getByRole("dialog").getByText("0.00", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to records", exact: true }).click(); await expect(detail(page, 4)).toBeFocused();
});
test("GIP detail preserves search, filter, sort and page size", async ({ page }) => {
  await workspace(page); await search(page).fill("2026-02-15");
  await page.getByLabel("Status", { exact: true }).selectOption("Completed");
  await expect(rows(page)).toHaveCount(4);
  await page.getByLabel("Rows per page").selectOption("20");
  const sort = page.getByRole("button", { name: "Sort by Intern Name", exact: true }); await sort.click(); await sort.click();
  await detail(page, 24).click(); await page.getByRole("button", { name: "Back to records", exact: true }).click();
  await expect(search(page)).toHaveValue("2026-02-15"); await expect(page.getByLabel("Status", { exact: true })).toHaveValue("Completed");
  await expect(page.getByLabel("Rows per page")).toHaveValue("20"); await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).first()).toContainText("Intern 24"); await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
});
test("GIP Create validates inline and saves only to this mounted workspace", async ({ page }) => {
  await workspace(page); const requests: string[] = [];
  page.on("request", request => { if (request.resourceType() !== "font" && !isFixtureScriptChunk(request)) requests.push(request.url()); });
  await add(page).click(); const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/provisionally required/)).toBeVisible();
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  const intern = dialog.getByLabel(label("Intern Name")); await expect(intern).toBeFocused(); await expect(intern).toHaveAttribute("aria-invalid", "true");
  await intern.fill("Fictional New Intern"); await dialog.getByLabel(label("Monthly Allowance")).fill("1.001");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(dialog.getByLabel(label("Monthly Allowance"))).toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel(label("Monthly Allowance")).fill("0.00");
  await expect(dialog.getByLabel(label("Status"))).toHaveValue("Onboarding");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(dialog).toHaveCount(0); await expect(add(page)).toBeFocused();
  await expect(page.getByLabel("GIP demonstration data notice")).toContainText("25 fictional records");
  await search(page).fill("Fictional New Intern"); await expect(rows(page)).toHaveCount(1); await expect(rows(page)).toContainText("0.00");
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  await page.reload(); await expect(page.getByLabel("GIP demonstration data notice")).toContainText("24 fictional records");
});
test("GIP duplicate-submit guard prevents double save but permits separate same-name applications", async ({ page }) => {
  await workspace(page);
  for (const count of [25, 26]) {
    await add(page).click(); await page.getByRole("dialog").getByLabel(label("Intern Name")).fill("Fictional Repeated Intern");
    await page.locator('[role="dialog"] form').evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByLabel("GIP demonstration data notice")).toContainText(`${count} fictional records`);
  }
  await search(page).fill("Fictional Repeated Intern"); await expect(rows(page)).toHaveCount(2);
});
test("GIP Edit prepopulates all fields and preserves pagination after saving", async ({ page }) => {
  await workspace(page); await page.getByRole("button", { name: "Next", exact: true }).click();
  const trigger = edit(page, 11); await trigger.click(); const dialog = page.getByRole("dialog");
  for (const [name, value] of Object.entries({ "Intern Name": "Demonstration Intern 11", "Assigned Office": "Fictional Assigned Office B", "Start Date": "2026-01-15", "Monthly Allowance": "100.00", "Status": "Active" })) await expect(dialog.getByLabel(label(name))).toHaveValue(value);
  await dialog.getByLabel(label("Assigned Office")).fill("Fictional Updated Assigned Office"); await dialog.getByLabel(label("Monthly Allowance")).fill("999999999999.99");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused(); await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  await expect(rows(page).first()).toContainText("Fictional Updated Assigned Office"); await expect(rows(page).first()).toContainText("999999999999.99");
});
test("GIP edits preserve filters and restore focus when an edited row leaves the result", async ({ page }) => {
  await workspace(page); await search(page).fill("intern 24"); await page.getByLabel("Status", { exact: true }).selectOption("Completed");
  await expect(rows(page)).toHaveCount(1); await edit(page, 24).click();
  await page.getByRole("dialog").getByLabel(label("Status")).selectOption("Onboarding");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("intern 24"); await expect(page.getByLabel("Status", { exact: true })).toHaveValue("Completed");
  await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
});
test("GIP Cancel/Escape protect unsaved changes and restore focus", async ({ page }) => {
  await workspace(page); const trigger = add(page); await trigger.click();
  await page.getByRole("dialog").getByLabel(label("Intern Name")).fill("Fictional Unsaved Intern"); await page.keyboard.press("Escape");
  const confirmation = page.getByRole("alertdialog"); await expect(confirmation).toHaveAccessibleName("Discard unsaved changes?");
  await expect(confirmation.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await confirmation.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByRole("dialog").getByLabel(label("Intern Name"))).toHaveValue("Fictional Unsaved Intern");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(trigger).toBeFocused();
  await expect(page.getByLabel("GIP demonstration data notice")).toContainText("24 fictional records");
  await trigger.click(); await expect(page.getByRole("dialog").getByLabel(label("Intern Name"))).toHaveValue("");
});
test("GIP anonymous and cross-program access disclose no record payload", async ({ page }) => {
  await page.goto("/gip"); await expect(page).toHaveURL(origin + "/login?next=%2Fgip");
  expect(await page.content()).not.toContain('id="r03-gip-records"');
  await login(page, { role: "STAFF", assignedTupad: true });
  await page.goto("/programs/tupad"); await expect(page.getByRole("table")).toBeVisible();
  await page.goto("/gip"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain("Demonstration Intern");
  expect(await page.content()).not.toContain('id="r03-gip-records"');
});
test("GIP VIEWER sees records without mutations; GIP assignment does not grant TUPAD", async ({ page }) => {
  await workspace(page, { role: "VIEWER", assignedGip: true }); await expect(rows(page)).toHaveCount(10);
  await expect(add(page)).toHaveCount(0); await expect(page.getByRole("button", { name: /^Edit GIP/ })).toHaveCount(0);
  await detail(page, 1).click(); await expect(page.getByRole("dialog")).toBeVisible();
  await page.goto("/programs/tupad"); await expect(page).toHaveURL(origin + "/access-denied");
});
test("GIP revoked SUPER_ADMIN grants are enforced independently", async ({ page }) => {
  await workspace(page, { noGipCreate: true, noGipUpdate: true });
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toHaveCount(0); await expect(edit(page, 1)).toHaveCount(0);
  await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { noGip: true } });
  await page.goto("/gip"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain('id="r03-gip-records"');
});
test("GIP disabled account is denied before records are rendered", async ({ page }) => {
  await login(page); await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { disabled: true } });
  await page.goto("/gip"); await expect(page).toHaveURL(/\/login\?next=%2Fgip&reason=access$/);
  expect(await page.content()).not.toContain('id="r03-gip-records"');
});
test("GIP initial empty state still allows authorized synthetic creation", async ({ page }) => {
  await workspace(page, {}, "?empty"); await expect(page.getByRole("heading", { name: "No GIP demonstration records" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await add(page).click(); await page.getByRole("dialog").getByLabel(label("Intern Name")).fill("Fictional First Intern");
  await page.getByRole("button", { name: "Save record", exact: true }).click(); await expect(rows(page)).toHaveCount(1);
});
test("GIP Start Date remains date-only, optional and independent from completion status", async ({ page }) => {
  await workspace(page); await add(page).click(); const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label("Intern Name")).fill("Fictional Date Intern");
  await dialog.getByLabel(label("Start Date")).fill("2024-02-29");
  await dialog.getByLabel(label("Monthly Allowance")).fill("25.50");
  await expect(dialog.getByLabel(label("Status"))).toHaveValue("Onboarding");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await search(page).fill("Fictional Date Intern"); await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("2024-02-29"); await expect(rows(page).first()).toContainText("25.50");
  await expect(rows(page).first()).toContainText("Onboarding");
  await page.getByRole("button", { name: /^Edit GIP Fictional Date Intern/ }).click();
  await page.getByRole("dialog").getByLabel(label("Start Date")).fill("");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(rows(page).first()).not.toContainText("2024-02-29");
  await expect(rows(page).first()).toContainText("Onboarding");
});
test("GIP loading and sanitized error/retry states reuse the approved components", async ({ page }) => {
  await workspace(page, {}, "?loading"); await expect(page.getByLabel("Loading GIP records")).toBeVisible();
  expect(await page.content()).not.toContain("Demonstration Intern 01");
  await page.goto("/gip?error");
  await expect(page.getByRole("alert")).toContainText("GIP records unavailable");
  expect(await page.content()).not.toContain("Demonstration Intern 01");
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(rows(page)).toHaveCount(10);
});
test("GIP dates and allowance corrections never automatically complete an internship", async ({ page }) => {
  await workspace(page); await add(page).click(); const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label("Intern Name")).fill("Fictional Internship Dates");
  await dialog.getByLabel(label("Start Date")).fill("1900-01-01");
  await dialog.getByLabel(label("Monthly Allowance")).fill("12345.67");
  await expect(dialog.getByLabel(label("Status"))).toHaveValue("Onboarding");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await search(page).fill("Fictional Internship Dates"); await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("1900-01-01"); await expect(rows(page)).toContainText("12345.67"); await expect(rows(page)).toContainText("Onboarding");
  await page.getByRole("button", { name: /^Edit GIP Fictional Internship Dates/ }).click();
  await page.getByRole("dialog").getByLabel(label("Start Date")).fill("2099-12-31");
  await page.getByRole("dialog").getByLabel(label("Monthly Allowance")).fill("0.00");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(rows(page)).toContainText("2099-12-31"); await expect(rows(page)).toContainText("0.00"); await expect(rows(page)).toContainText("Onboarding");
  for (const name of ["Pay allowance", "Disburse", "Complete internship"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
});
test("GIP text is inert and fictional records are absent from public scripts", async ({ page }) => {
  await workspace(page); const canary = '<img src=x onerror="window.gipCanary=true">';
  await add(page).click(); await page.getByRole("dialog").getByLabel(label("Intern Name")).fill(canary);
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await search(page).fill(canary); await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button", { name: /^View GIP details for/ }).click();
  await expect(page.getByRole("dialog").getByText(canary, { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog").locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, "gipCanary"))).toBeUndefined();
  expect(await (await page.request.get("/__r03/script.js")).text()).not.toContain("Demonstration Intern 01");
});
for (const width of [375, 768]) test(`GIP responsive controls and keyboard focus stay usable at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 812 }); await workspace(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const tableRegion = page.getByRole("region", { name: /GIP demonstration records table/ });
  await tableRegion.focus(); await expect(tableRegion).toBeFocused();
  await add(page).focus(); await page.keyboard.press("Enter"); const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(label("Intern Name"))).toBeFocused();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    await expect.poll(() => dialog.evaluate(node => node.contains(document.activeElement))).toBe(true);
  }
  const box = await dialog.boundingBox(); expect(box!.width).toBeLessThanOrEqual(width);
  await page.keyboard.press("Escape"); await expect(add(page)).toBeFocused();
});

import { isFixtureScriptChunk } from "./support/requests";
import { test as base, expect, type Page } from "@playwright/test";

const origin = "http://127.0.0.1:4318";
const label = (name: string) => new RegExp(`^${name}(?:\\s*\\(required\\))?$`);
const test = base.extend<{ offlineJobReferral: void }>({ offlineJobReferral: [async ({ context, request }, use) => {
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
  await login(page, scenario); await page.goto("/job-referrals" + query);
}
const rows = (page: Page) => page.locator("tbody tr");
const add = (page: Page) => page.getByRole("button", { name: "Add job referral (demo)", exact: true });
const search = (page: Page) => page.getByLabel("Search Job Referrals demonstration records");
const edit = (page: Page, number: number) => page.getByRole("button", { name: `Edit job referral Demonstration Job Referral ${String(number).padStart(2, "0")} · 00000001-0000-4000-8000-${String(number).padStart(12, "0")}`, exact: true });
const detail = (page: Page, number: number) => page.getByRole("button", { name: `View job referral details for Demonstration Job Referral ${String(number).padStart(2, "0")} · 00000001-0000-4000-8000-${String(number).padStart(12, "0")}`, exact: true });

test("JobReferral table boots with five PDF columns and explicit temporary-data notice", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await workspace(page);
  await expect(page.getByRole("heading", { name: "Job Referrals" })).toBeVisible();
  await expect(page.getByLabel("Job Referrals demonstration data notice")).toContainText("24 fictional records");
  for (const name of ["Applicant Name", "Employer", "Date Issued", "Position", "Status"]) await expect(page.getByRole("button", { name: `Sort by ${name}`, exact: true })).toBeVisible();
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toBeVisible();
  for (const name of ["Delete", "Import", "Export"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("JobReferral pagination and name/position text sorting work", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible(); await expect(rows(page).first()).toContainText("Job Referral 11");
  await page.getByRole("button", { name: "Next", exact: true }).click(); await expect(rows(page)).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await page.getByLabel("Rows per page").selectOption("20"); await expect(rows(page)).toHaveCount(20);
  const sort = page.getByRole("button", { name: "Sort by Applicant Name", exact: true });
  await sort.click(); await sort.click(); await expect(rows(page).first()).toContainText("Job Referral 24");
  await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
  const position = page.getByRole("button", { name: "Sort by Position", exact: true });
  await position.click(); await expect(rows(page).first()).toContainText("Job Referral 01");
  await expect(rows(page).nth(1).locator("td").nth(3)).toHaveText("DEMO-JR-POSITION-0002");
  await position.click(); await expect(rows(page).first().locator("td").nth(3)).toHaveText("DEMO-JR-POSITION-0024");
});
test("JobReferral search covers every field, combines with status and resets pagination", async ({ page }) => {
  await workspace(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await search(page).fill("2026-02-15"); await expect(page.getByRole("status")).toContainText("of 12 records");
  await expect(page.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await page.getByLabel("Status", { exact: true }).selectOption("Issued"); await expect(rows(page)).toHaveCount(3);
  await search(page).fill("no matching fictional job referral"); await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click(); await expect(search(page)).toBeFocused(); await expect(rows(page)).toHaveCount(6);
  await page.getByLabel("Status", { exact: true }).selectOption("");
  for (const term of ["job referral 24", "employer c", "DEMO-JR-POSITION-0024", "hired"]) {
    await search(page).fill(term); await expect(page.getByRole("status")).not.toHaveText("0 records");
    await expect(page.getByText("Updating results…", { exact: true })).toHaveCount(0);
    await expect(rows(page).first()).toContainText(new RegExp(term.replace(".", "\\."), "i"));
  }
});
test("JobReferral detail groups fields, shows missing values and returns keyboard focus", async ({ page }) => {
  await workspace(page); const trigger = detail(page, 1); await trigger.focus(); await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Job-referral record · Demonstration Job Referral 01");
  await expect(dialog.getByRole("heading", { name: "Job-referral record · Demonstration Job Referral 01" })).toBeFocused();
  for (const name of ["Job-referral information", "Referral information"]) await expect(dialog.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(dialog.getByText("Not provided", { exact: true })).toHaveCount(3);
  await page.keyboard.press("Escape"); await expect(trigger).toBeFocused();
  await detail(page, 4).click(); await expect(page.getByRole("dialog").getByText("DEMO-JR-POSITION-0004", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to records", exact: true }).click(); await expect(detail(page, 4)).toBeFocused();
});
test("JobReferral detail preserves search, filter, sort and page size", async ({ page }) => {
  await workspace(page); await search(page).fill("2026-02-15");
  await page.getByLabel("Status", { exact: true }).selectOption("Not Hired");
  await expect(rows(page)).toHaveCount(3);
  await page.getByLabel("Rows per page").selectOption("20");
  const sort = page.getByRole("button", { name: "Sort by Applicant Name", exact: true }); await sort.click(); await sort.click();
  await detail(page, 24).click(); await page.getByRole("button", { name: "Back to records", exact: true }).click();
  await expect(search(page)).toHaveValue("2026-02-15"); await expect(page.getByLabel("Status", { exact: true })).toHaveValue("Not Hired");
  await expect(page.getByLabel("Rows per page")).toHaveValue("20"); await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toContainText("Job Referral 24"); await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
});
test("JobReferral Create validates inline and saves only to this mounted workspace", async ({ page }) => {
  await workspace(page); const requests: string[] = [];
  page.on("request", request => { if (request.resourceType() !== "font" && !isFixtureScriptChunk(request)) requests.push(request.url()); });
  await add(page).click(); const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/provisionally required/)).toBeVisible();
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  const applicant = dialog.getByLabel(label("Applicant Name")); await expect(applicant).toBeFocused(); await expect(applicant).toHaveAttribute("aria-invalid", "true");
  await applicant.fill("Fictional New Job Referral"); await dialog.getByLabel(label("Position")).fill("demo\u0001position");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(dialog.getByLabel(label("Position"))).toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel(label("Position")).fill("000-DEMO");
  await expect(dialog.getByLabel(label("Status"))).toHaveValue("Issued");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(dialog).toHaveCount(0); await expect(add(page)).toBeFocused();
  await expect(page.getByLabel("Job Referrals demonstration data notice")).toContainText("25 fictional records");
  await search(page).fill("Fictional New Job Referral"); await expect(rows(page)).toHaveCount(1); await expect(rows(page)).toContainText("000-DEMO");
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
  await page.reload(); await expect(page.getByLabel("Job Referrals demonstration data notice")).toContainText("24 fictional records");
});
test("JobReferral duplicate-submit guard prevents double save but permits separate same-name applications", async ({ page }) => {
  await workspace(page);
  for (const count of [25, 26]) {
    await add(page).click(); await page.getByRole("dialog").getByLabel(label("Applicant Name")).fill("Fictional Repeated Job Referral");
    await page.locator('[role="dialog"] form').evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit(); });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByLabel("Job Referrals demonstration data notice")).toContainText(`${count} fictional records`);
  }
  await search(page).fill("Fictional Repeated Job Referral"); await expect(rows(page)).toHaveCount(2);
});
test("JobReferral Edit prepopulates all fields and preserves pagination after saving", async ({ page }) => {
  await workspace(page); await page.getByRole("button", { name: "Next", exact: true }).click();
  const trigger = edit(page, 11); await trigger.click(); const dialog = page.getByRole("dialog");
  for (const [name, value] of Object.entries({ "Applicant Name": "Demonstration Job Referral 11", "Employer": "Fictional Employer B", "Date Issued": "2026-01-15", "Position": "DEMO-JR-POSITION-0011", "Status": "Hired" })) await expect(dialog.getByLabel(label(name))).toHaveValue(value);
  await dialog.getByLabel(label("Employer")).fill("Fictional Updated Employer"); await dialog.getByLabel(label("Position")).fill("+63-DEMO ext 00");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click(); await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused(); await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  await expect(rows(page).first()).toContainText("Fictional Updated Employer"); await expect(rows(page).first()).toContainText("+63-DEMO ext 00");
});
test("JobReferral edits preserve filters and restore focus when an edited row leaves the result", async ({ page }) => {
  await workspace(page); await search(page).fill("job referral 24"); await page.getByLabel("Status", { exact: true }).selectOption("Not Hired");
  await expect(rows(page)).toHaveCount(1); await edit(page, 24).click();
  await page.getByRole("dialog").getByLabel(label("Status")).selectOption("Issued");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("job referral 24"); await expect(page.getByLabel("Status", { exact: true })).toHaveValue("Not Hired");
  await expect(page.getByRole("heading", { name: "No matching records" })).toBeVisible();
});
test("JobReferral Cancel/Escape protect unsaved changes and restore focus", async ({ page }) => {
  await workspace(page); const trigger = add(page); await trigger.click();
  await page.getByRole("dialog").getByLabel(label("Applicant Name")).fill("Fictional Unsaved Job Referral"); await page.keyboard.press("Escape");
  const confirmation = page.getByRole("alertdialog"); await expect(confirmation).toHaveAccessibleName("Discard unsaved changes?");
  await expect(confirmation.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await confirmation.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByRole("dialog").getByLabel(label("Applicant Name"))).toHaveValue("Fictional Unsaved Job Referral");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0); await expect(trigger).toBeFocused();
  await expect(page.getByLabel("Job Referrals demonstration data notice")).toContainText("24 fictional records");
  await trigger.click(); await expect(page.getByRole("dialog").getByLabel(label("Applicant Name"))).toHaveValue("");
});
test("JobReferral anonymous and cross-program access disclose no record payload", async ({ page }) => {
  await page.goto("/job-referrals"); await expect(page).toHaveURL(origin + "/login?next=%2Fjob-referrals");
  expect(await page.content()).not.toContain('id="r03-job-referrals-records"');
  await login(page, { role: "STAFF", assignedTupad: true });
  await page.goto("/programs/tupad"); await expect(page.getByRole("table")).toBeVisible();
  await page.goto("/job-referrals"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain("Demonstration Job Referral");
  expect(await page.content()).not.toContain('id="r03-job-referrals-records"');
});
test("JobReferral VIEWER sees records without mutations; JobReferral assignment does not grant TUPAD", async ({ page }) => {
  await workspace(page, { role: "VIEWER", assignedJobReferral: true }); await expect(rows(page)).toHaveCount(10);
  await expect(add(page)).toHaveCount(0); await expect(page.getByRole("button", { name: /^Edit job referral/ })).toHaveCount(0);
  await detail(page, 1).click(); await expect(page.getByRole("dialog")).toBeVisible();
  await page.goto("/programs/tupad"); await expect(page).toHaveURL(origin + "/access-denied");
});
test("JobReferral revoked SUPER_ADMIN grants are enforced independently", async ({ page }) => {
  await workspace(page, { noJobReferralCreate: true, noJobReferralUpdate: true });
  await expect(rows(page)).toHaveCount(10); await expect(add(page)).toHaveCount(0); await expect(edit(page, 1)).toHaveCount(0);
  await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { noJobReferral: true } });
  await page.goto("/job-referrals"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain('id="r03-job-referrals-records"');
});
test("JobReferral disabled account is denied before records are rendered", async ({ page }) => {
  await login(page); await page.request.post("/__r03/scenario", { headers: { Origin: origin }, data: { disabled: true } });
  await page.goto("/job-referrals"); await expect(page).toHaveURL(/\/login\?next=%2Fjob-referrals&reason=access$/);
  expect(await page.content()).not.toContain('id="r03-job-referrals-records"');
});
test("JobReferral initial empty state still allows authorized synthetic creation", async ({ page }) => {
  await workspace(page, {}, "?empty"); await expect(page.getByRole("heading", { name: "No Job Referrals demonstration records" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await add(page).click(); await page.getByRole("dialog").getByLabel(label("Applicant Name")).fill("Fictional First Job Referral");
  await page.getByRole("button", { name: "Save record", exact: true }).click(); await expect(rows(page)).toHaveCount(1);
});
test("JobReferral Date Issued remains date-only, optional and independent from hiring verification", async ({ page }) => {
  await workspace(page); await add(page).click(); const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label("Applicant Name")).fill("Fictional Date Job Referral");
  await dialog.getByLabel(label("Date Issued")).fill("2024-02-29");
  await dialog.getByLabel(label("Position")).fill("000-DATE-DEMO");
  await expect(dialog.getByLabel(label("Status"))).toHaveValue("Issued");
  await dialog.getByRole("button", { name: "Save record", exact: true }).click();
  await search(page).fill("Fictional Date Job Referral"); await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("2024-02-29"); await expect(rows(page).first()).toContainText("000-DATE-DEMO");
  await expect(rows(page).first()).toContainText("Issued");
  await page.getByRole("button", { name: /^Edit job referral Fictional Date Job Referral/ }).click();
  await page.getByRole("dialog").getByLabel(label("Date Issued")).fill("");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(rows(page).first()).not.toContainText("2024-02-29");
  await expect(rows(page).first()).toContainText("Issued");
});
test("JobReferral loading and sanitized error/retry states reuse the approved components", async ({ page }) => {
  await workspace(page, {}, "?loading"); await expect(page.getByLabel("Loading Job Referrals records")).toBeVisible();
  expect(await page.content()).not.toContain("Demonstration Job Referral 01");
  await page.goto("/job-referrals?error");
  await expect(page.getByRole("alert")).toContainText("Job Referrals records unavailable");
  expect(await page.content()).not.toContain("Demonstration Job Referral 01");
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(rows(page)).toHaveCount(10);
});
test("Job Referrals assignment never grants access to Job Seekers or exposes linked fixtures", async ({ page }) => {
  await workspace(page, { role: "STAFF", assignedJobReferral: true });
  expect(await page.content()).not.toContain('id="r03-job-seekers-records"');
  await add(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Optional Job Seeker linking/)).toBeVisible();
  await expect(dialog.getByLabel(/Job Seeker ID/i)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto("/job-seekers"); await expect(page).toHaveURL(origin + "/access-denied");
  expect(await page.content()).not.toContain("Demonstration Job Seeker");
});
test("referral text renders inertly without executable markup or public fixture payloads", async ({ page }) => {
  await workspace(page); const canary = '<img src=x onerror="window.referralCanary=true">';
  await add(page).click(); await page.getByRole("dialog").getByLabel(label("Applicant Name")).fill(canary);
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await search(page).fill(canary); await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).getByText(canary, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^View job referral details for/ }).click();
  await expect(page.getByRole("dialog").getByText(canary, { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog").locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, "referralCanary"))).toBeUndefined();
  expect(await (await page.request.get("/__r03/script.js")).text()).not.toContain("Demonstration Job Referral 01");
});
for (const width of [375, 768]) test(`JobReferral responsive controls and keyboard focus stay usable at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 812 }); await workspace(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const tableRegion = page.getByRole("region", { name: /Job Referrals demonstration records table/ });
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

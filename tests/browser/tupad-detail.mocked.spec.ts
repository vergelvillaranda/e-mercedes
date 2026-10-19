import { test as base, expect, type Page, type Locator } from "@playwright/test";

const origin = "http://127.0.0.1:4318";
const test = base.extend<{ isolatedDetail: void }>({ isolatedDetail: [async ({ context, request }, use) => {
  expect(await (await request.get("/__r03/health")).json()).toEqual({ r03SyntheticOnly: true, auth: "mocked", database: "memory", nextWireProtocol: false });
  const violations: string[] = [];
  await context.route("**/*", (route) => {
    if (new URL(route.request().url()).origin !== origin) { violations.push("External request blocked"); return route.abort(); }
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
async function table(page: Page) { await login(page); await page.goto("/programs/tupad"); await expect(page.getByRole("table")).toBeVisible(); }
const field = (dialog: Locator, label: string) => dialog.getByText(label, { exact: true }).locator("..").locator("dd");

test("detail: opens complete grouped fictional record with consistent status", async ({ page }) => {
  await table(page);
  await page.getByRole("button", { name: "View details for DEMO-003", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("TUPAD record · DEMO-003");
  await expect(dialog.getByLabel("Fictional detail data notice")).toContainText("not real beneficiaries");
  for (const title of ["Beneficiary information", "Address information", "Program information", "Historical source information"]) {
    await expect(dialog.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }
  const expected = {
    "TUPAD ID No.": "DEMO-003", "Full name": "Demonstration Beneficiary 03", "Sex": "Female (fictional)",
    "Birthdate (YYYY-MM-DD)": "1990-01-15", "Contact number": "DEMO-CONTACT-003 (not dialable)",
    "Street": "Fictional Street 03", "Barangay": "Demo Barangay C", "Municipality": "Mercedes (demo)",
    "Province": "Camarines Norte (demo)", "Batch / Period": "Demo Batch A / 2026", "Status": "Released",
    "Days worked": "10", "Daily wage (PHP)": "570.00", "Total amount (PHP)": "5700.00",
    "Source file": "DEMO-ONLY-tupad-payroll.xlsx", "Source sheet": "DEMO Payroll",
  };
  for (const [label, value] of Object.entries(expected)) await expect(field(dialog, label)).toHaveText(value);
  await expect(dialog.getByRole("link")).toHaveCount(0);
  for (const label of ["Edit", "Delete", "Save", "Release", "Download"]) await expect(dialog.getByRole("button", { name: label, exact: true })).toHaveCount(0);
});
test("detail: registry-only and optional data are not replaced with invented payroll", async ({ page }) => {
  await table(page);
  await page.getByRole("button", { name: "View details for DEMO-001", exact: true }).click();
  let dialog = page.getByRole("dialog");
  for (const label of ["Sex", "Birthdate (YYYY-MM-DD)", "Contact number", "Street", "Days worked", "Daily wage (PHP)", "Total amount (PHP)"]) {
    await expect(field(dialog, label)).toHaveText("Not provided");
  }
  await expect(field(dialog, "Source file")).toHaveText("DEMO-ONLY-tupad-registry.xlsx");
  await expect(field(dialog, "Status")).toHaveText("Pending");
  await dialog.getByRole("button", { name: "Back to records" }).click();
  await page.getByRole("button", { name: "View details for DEMO-002", exact: true }).click();
  dialog = page.getByRole("dialog");
  await expect(field(dialog, "Source file")).toHaveText("Not provided");
  await expect(field(dialog, "Source sheet")).toHaveText("Not provided");
  await expect(field(dialog, "Total amount (PHP)")).toHaveText("Not provided");
  await expect(field(dialog, "Status")).toHaveText("Approved");
});
test("detail: closing preserves search, status filter, sort and pagination without navigation", async ({ page }) => {
  await table(page);
  const search = page.getByLabel("Search TUPAD demonstration records");
  await search.fill("batch b"); await expect(page.getByRole("status")).toContainText("of 12 records");
  const sort = page.getByRole("button", { name: "Sort by Beneficiary", exact: true });
  await sort.click(); await sort.click(); await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Page 2 of 2", { exact: true })).toBeVisible();
  const trigger = page.getByRole("button", { name: "View details for DEMO-014", exact: true });
  const requests: string[] = [];
  page.on("request", request => requests.push(new URL(request.url()).pathname));
  await trigger.click(); await page.getByRole("dialog").getByRole("button", { name: "Back to records" }).click();
  await expect(trigger).toBeFocused(); await expect(search).toHaveValue("batch b");
  await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
  await expect(page.getByText("Page 2 of 2", { exact: true })).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByLabel("Status", { exact: true }).selectOption("Pending");
  await page.getByRole("button", { name: "View details for DEMO-017", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Status", { exact: true })).toHaveValue("Pending");
  await expect(search).toHaveValue("batch b"); await expect(page.locator("tbody tr")).toHaveCount(3);
  await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
  expect(requests).toEqual([]); await expect(page).toHaveURL(origin + "/programs/tupad");
});
test("detail: keyboard opens, starts at title, traps focus and restores trigger", async ({ page }) => {
  await table(page);
  const trigger = page.getByRole("button", { name: "View details for DEMO-003", exact: true });
  await trigger.focus(); await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "TUPAD record · DEMO-003", exact: true })).toBeFocused();
  await page.keyboard.press("Tab"); await expect(dialog.getByRole("region", { name: "Record detail fields", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab"); await expect(dialog.getByRole("button", { name: "Back to records" })).toBeFocused();
  await page.keyboard.press("Tab"); await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await page.keyboard.press("Tab"); await expect(dialog.getByRole("region", { name: "Record detail fields", exact: true })).toBeFocused();
  await page.keyboard.press("Escape"); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
  await page.keyboard.press("Space"); await dialog.getByRole("button", { name: "Close", exact: true }).click(); await expect(trigger).toBeFocused();
});
for (const id of ["demo-tupad-999", "demo-tupad-03", "<img src=x onerror=alert(1)>"]) {
  test(`detail: safely handles an unavailable/malformed identifier ${JSON.stringify(id)}`, async ({ page }) => {
    await login(page); await page.goto("/__r03/records-components?detailId=" + encodeURIComponent(id));
    await page.getByRole("button", { name: "View record details", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveAccessibleName("TUPAD record unavailable");
    await expect(dialog.getByRole("heading", { name: "Record unavailable", exact: true })).toBeVisible();
    expect(await dialog.textContent()).not.toContain(id);
    await expect(dialog.locator("dl")).toHaveCount(0); await expect(dialog.locator("img")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Back to records" }).click(); await expect(dialog).toHaveCount(0);
  });
}
test("detail: expanded values are absent from public script and anonymous responses", async ({ page, request }) => {
  const script = await (await request.get("/__r03/script.js")).text();
  for (const value of ["DEMO-CONTACT-003", "DEMO-ONLY-tupad-payroll.xlsx", "1990-01-15"]) expect(script).not.toContain(value);
  const response = await request.get("/programs/tupad");
  const body = await response.text();
  expect(new URL(response.url()).pathname).toBe("/login");
  expect(body).not.toContain("r03-tupad-records");expect(body).not.toContain("DEMO-CONTACT-003");
  await page.goto("/programs/tupad"); await expect(page.getByRole("dialog")).toHaveCount(0);
});
for (const scenario of [{ role: "STAFF" }, { role: "SUPER_ADMIN", noTupad: true }]) {
  test(`detail: denied ${scenario.role} receives no expanded payload`, async ({ page }) => {
    await login(page, scenario);
    const response = await page.goto("/programs/tupad");
    await expect(page).toHaveURL(origin + "/access-denied");
    const body = await response!.text();
    expect(body).not.toContain("r03-tupad-records");expect(body).not.toContain("DEMO-CONTACT-003");
    await expect(page.getByRole("button", { name: /View details for/ })).toHaveCount(0);
  });
}
test("detail: assigned VIEWER can inspect without mutation controls", async ({ page }) => {
  await login(page, { role: "VIEWER", assignedTupad: true }); await page.goto("/programs/tupad");
  await page.getByRole("button", { name: "View details for DEMO-003", exact: true }).click();
  const dialog = page.getByRole("dialog"); await expect(field(dialog, "TUPAD ID No.")).toHaveText("DEMO-003");
  await expect(dialog.getByRole("button")).toHaveCount(2);
});
for (const width of [375, 768]) test(`detail: scrollable mobile/tablet layout at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 667 }); await table(page);
  await page.getByRole("button", { name: "View details for DEMO-003", exact: true }).click();
  const dialog = page.getByRole("dialog"); const box = await dialog.boundingBox();
  expect(box).not.toBeNull(); expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  expect(box!.height).toBeLessThanOrEqual(667 * 0.9 + 1);
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await dialog.getByRole("heading", { name: "Historical source information", exact: true }).scrollIntoViewIfNeeded();
  await expect(field(dialog, "Source file")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Back to records" })).toBeInViewport();
  await dialog.getByRole("button", { name: "Back to records" }).click();
  await expect(page.getByRole("button", { name: "View details for DEMO-003", exact: true })).toBeFocused();
});

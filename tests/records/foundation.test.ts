import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { filterRecords, normalizeRecordSearch } from "../../src/lib/records/search";
import { TUPAD_STATUSES, tupadSearchValues } from "../../src/features/tupad/demo-records";
import { TUPAD_DEMO_RECORDS } from "../../src/features/tupad/demo-data.server";

test("search normalizes whitespace, case and compatibility characters", () => {
  assert.equal(normalizeRecordSearch("  ＤＥＭＯ-００１  "), "demo-001");
  assert.equal(filterRecords(TUPAD_DEMO_RECORDS, " demo-001 ", tupadSearchValues).length, 1);
});
test("blank search retains the collection without mutating it", () => {
  const result = filterRecords(TUPAD_DEMO_RECORDS, "  ", tupadSearchValues);
  assert.equal(result.length, 24); assert.notEqual(result, TUPAD_DEMO_RECORDS);
  assert.equal(TUPAD_DEMO_RECORDS[0].tupadId, "DEMO-001");
});
for (const query of ["demo-024", "beneficiary 24", "barangay c", "mercedes", "batch b", "completed"]) {
  test(`search matches the disclosed field: ${query}`, () => {
    assert.ok(filterRecords(TUPAD_DEMO_RECORDS, query, tupadSearchValues).length > 0);
  });
}
test("search does not implicitly inspect undisclosed or nested record fields", () => {
  const rows = [{ label: "Visible", privateNote: "Confidential canary" }];
  assert.deepEqual(filterRecords(rows, "canary", (row) => [row.label]), []);
});
test("field matching treats regex-like input as plain text", () => {
  assert.deepEqual(filterRecords(TUPAD_DEMO_RECORDS, ".*", tupadSearchValues), []);
});
test("status and search combine rather than overriding each other", () => {
  assert.equal(filterRecords(TUPAD_DEMO_RECORDS, "batch b", tupadSearchValues, (row) => row.status === "Pending").length, 3);
  assert.equal(filterRecords(TUPAD_DEMO_RECORDS, "", tupadSearchValues, (row) => row.status === "Pending").length, 6);
});
test("fixtures have unique demonstration IDs and only defined illustrative statuses", () => {
  assert.equal(new Set(TUPAD_DEMO_RECORDS.map((row) => row.id)).size, 24);
  assert.equal(new Set(TUPAD_DEMO_RECORDS.map((row) => row.tupadId)).size, 24);
  for (const row of TUPAD_DEMO_RECORDS) {
    assert.equal(row.demonstration, true);
    assert.ok(row.fullName.startsWith("Demonstration Beneficiary"));
    assert.ok(TUPAD_STATUSES.includes(row.status));
    assert.deepEqual(Object.keys(row).sort(), ["id", "tupadId", "fullName", "barangay", "municipality", "batchPeriod", "status", "demonstration",
      "firstName", "middleName", "lastName", "extensionName", "sex", "birthdate", "contact", "street", "province", "daysWorked", "dailyWage", "totalAmount", "sourceFile", "sourceSheet"].sort());
  }
});
test("TUPAD leaf guard precedes rendering and no live CRUD/DB surface is introduced", () => {
  const page = readFileSync("src/app/(workspace)/programs/tupad/page.tsx", "utf8");
  assert.match(page, /await requirePageAccess\("\/programs\/tupad"\)/);
  assert.match(page,/redirect\("\/programs\/tupad\/beneficiaries"\)/);
  assert.ok(page.indexOf("await requirePageAccess") < page.indexOf('redirect("/programs/tupad/beneficiaries")'));
  for (const file of ["src/features/tupad/tupad-workspace.tsx", "src/features/tupad/demo-records.ts", "src/components/records/data-table.tsx"]) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /from ["'](?:postgres|@\/db|@\/lib\/supabase)|fetch\(|localStorage|sessionStorage/);
    assert.doesNotMatch(source, /["']use server["']/);
  }
});

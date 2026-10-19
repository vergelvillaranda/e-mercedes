import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("approved reference treatment has visible translucent glass and a Winery sidebar, with readable opaque data surfaces", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  assert.match(css, /--glass-fill: color-mix\(in srgb, var\(--card\) 52%, transparent\)/);
  assert.match(css, /--sidebar: var\(--brand-winery\)/); assert.match(css, /\.sidebar-surface \{ background: linear-gradient/);
  assert.match(css, /\.dashboard-overview-grid \{ grid-template-columns: minmax\(0, 1\.55fr\) minmax\(0, 1fr\)/);
  for (const file of ["src/components/records/record-form-dialog.tsx", "src/components/records/record-detail-dialog.tsx", "src/components/tables/table-surface.tsx"]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /glass-surface|backdrop-filter|backdrop-blur/);
  }
});
test("reference composition only reuses authorized aggregate DTOs, retaining source caveats and accessible chart alternatives", () => {
  const overview = readFileSync("src/features/dashboard/analytics-overview.tsx", "utf8"), panel = readFileSync("src/features/dashboard/analytics-panel.tsx", "utf8");
  assert.match(overview, /title: "Authorized program comparison", kind: "donut"/);
  assert.match(overview, /programs\.find\(program => program.program === "JOB_SEEKERS"\)/);
  assert.doesNotMatch(overview, /demo-data|fetch\(|getDatabase|createClient|localStorage|sessionStorage/);
  assert.match(panel, /Source & interpretation/); assert.match(panel, /<caption/); assert.match(panel, /Sample records/);
  assert.match(panel, /points\.slice\(0, limit\)/); assert.match(panel, /all \{points.length\} are in the data table/);
});

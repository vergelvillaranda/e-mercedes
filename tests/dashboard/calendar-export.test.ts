import assert from "node:assert/strict";
import test from "node:test";
import { CALENDAR_EXPORT_QUERY } from "../../src/features/dashboard/calendar-model";
import { isReleaseRouteEnabled } from "../../src/config/release";

test("calendar exports validate the current month, category, and optional selected date", () => {
  assert.deepEqual(CALENDAR_EXPORT_QUERY.parse({ month: "2026-12", type: "All" }), { month: "2026-12", type: "All" });
  assert.deepEqual(CALENDAR_EXPORT_QUERY.parse({ month: "2026-12", type: "Job Fair", date: "2026-12-02" }), {
    month: "2026-12", type: "Job Fair", date: "2026-12-02",
  });
  for (const input of [
    { month: "2026-13", type: "All" },
    { month: "9999-12", type: "All" },
    { month: "2026-12", type: "Unknown" },
    { month: "2026-12", type: "All", date: "2026-12-32" },
    { month: "2026-12", type: "All", date: "2026-11-30" },
    { month: "2026-12", type: "All", extra: true },
  ]) assert.equal(CALENDAR_EXPORT_QUERY.safeParse(input).success, false);
});

test("calendar export route follows the same production release gate as the page", () => {
  const prior = process.env.DASHBOARD_CALENDAR_ENABLED;
  try {
    process.env.DASHBOARD_CALENDAR_ENABLED = "true";
    assert.equal(isReleaseRouteEnabled("/calendar"), true);
    assert.equal(isReleaseRouteEnabled("/calendar/export"), true);
    process.env.DASHBOARD_CALENDAR_ENABLED = "false";
    assert.equal(isReleaseRouteEnabled("/calendar/export"), false);
  } finally {
    if (prior === undefined) delete process.env.DASHBOARD_CALENDAR_ENABLED;
    else process.env.DASHBOARD_CALENDAR_ENABLED = prior;
  }
});

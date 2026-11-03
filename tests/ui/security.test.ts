import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { dashboardContext } from "../dashboard/fixtures";
import { getDemoNotifications } from "../../src/features/notifications/data.server";
import { NOTIFICATION_PAYLOAD, NOTIFICATION_DESTINATIONS, notificationPresentation, notificationAge } from "../../src/features/notifications/model";
import { feedbackSuccessMessage, FEEDBACK_FAILURES } from "../../src/lib/feedback-contract";
import { appMetadata } from "../../src/config/metadata";
import { assertCircularIco, assertCircularPng } from "./favicon-assertions";
const reference = "2026-10-17T05:00:00Z";
test("server notification projection respects actual grants and program assignments before serialization", () => {
  const admin = dashboardContext(); assert.equal(getDemoNotifications(admin, reference).length, 11);
  const viewer = dashboardContext("VIEWER", ["TUPAD"]), scoped = getDemoNotifications(viewer, reference);
  assert.ok(scoped.some(item => item.module === "TUPAD"));
  assert.ok(scoped.every(item => item.module === "TUPAD" || item.module === "CALENDAR"));
  assert.doesNotMatch(JSON.stringify(scoped), /SPES|JOB_REFERRALS/);
  assert.deepEqual(getDemoNotifications({ ...admin, permissions: [] }, reference), []);
  assert.ok(!getDemoNotifications({ ...admin, permissions: admin.permissions.filter(key => key !== "spes.view") }, reference).some(item => item.module === "SPES"));
});
test("disabled, mismatched and invalid-reference contexts cannot obtain notification metadata", () => {
  const context = dashboardContext();
  assert.deepEqual(getDemoNotifications({ ...context, profile: { ...context.profile, accountStatus: "DISABLED" } } as unknown as typeof context, reference), []);
  assert.deepEqual(getDemoNotifications({ ...context, user: { id: "mismatched" } }, reference), []);
  assert.deepEqual(getDemoNotifications(context, "invalid"), []);
});
test("notification payload rejects actors, record data, arbitrary prose, URLs and provenance", () => {
  const item = getDemoNotifications(dashboardContext(), reference)[0];
  for (const key of ["actorId", "fullName", "contact", "amount", "recordId", "href", "description", "sourceFile", "cookie", "token"]) {
    assert.equal(NOTIFICATION_PAYLOAD.safeParse({ ...item, [key]: "SYNTHETIC_PRIVATE_VALUE" }).success, false);
  }
  assert.equal(NOTIFICATION_PAYLOAD.safeParse({ ...item, source: "live" }).success, false);
  assert.equal(NOTIFICATION_PAYLOAD.safeParse({ ...item, module: "UNKNOWN" }).success, false);
});
test("notifications have unique synthetic identifiers, safe fixed destinations and no personal payload", () => {
  const items = getDemoNotifications(dashboardContext(), reference);
  assert.equal(new Set(items.map(item => item.id)).size, items.length);
  for (const item of items) {
    assert.equal(NOTIFICATION_PAYLOAD.safeParse(item).success, true);
    const view = notificationPresentation(item);
    assert.equal(view.href, NOTIFICATION_DESTINATIONS[item.module].href);
    assert.doesNotMatch(view.href, /[?#]|\/\/|demo-/);
    assert.match(view.description, /Fictional demonstration/);
    assert.deepEqual(Object.keys(item).sort(), ["event", "id", "module", "occurredAt", "source", "unread"]);
  }
});
test("relative notification labels are deterministic without hydration-clock differences", () => {
  assert.equal(notificationAge(reference, reference), "Just now");
  assert.equal(notificationAge("2026-10-17T04:53:00Z", reference), "7 min ago");
  assert.equal(notificationAge("2026-10-17T03:00:00Z", reference), "2 hr ago");
});
test("success/error vocabulary is truthful, fixed and has no provider or beneficiary details", () => {
  assert.match(feedbackSuccessMessage({ scope: "demonstration", subject: "record" }, "create").title, /Demonstration record created/);
  assert.match(feedbackSuccessMessage({ scope: "demonstration", subject: "event" }, "edit").description, /No live database changes/);
  assert.match(feedbackSuccessMessage({ scope: "draft", subject: "request" }, "edit").title, /not applied/);
  assert.equal(Object.keys(FEEDBACK_FAILURES).length, 4);
  assert.doesNotMatch(JSON.stringify(FEEDBACK_FAILURES), /SYNTHETIC_PRIVATE/);
});
test("derived PNG/ICO metadata and pixel conversion preserve the supplied PESO seal", async () => {
  const sharp = createRequire(import.meta.url)("sharp");
  const original = readFileSync("public/peso_logo.jpeg");
  const mark = await sharp("public/peso-mark.png").metadata(); assert.equal(mark.width, 256); assert.equal(mark.height, 256);
  const dtr = await sharp("public/dtr-logo.png").metadata();
  assert.deepEqual([dtr.format, dtr.width, dtr.height, dtr.channels], ["png", 512, 512, 4]);
  assert.ok(readFileSync("public/dtr-logo.png").byteLength < 160_000, "optimized DTR logo stays below 160 KB");
  assert.equal(createHash("sha256").update(original).digest("hex"), "cef73e03f73d94364c8e1d5a48949746b53d97583188d27cc6e0ae4b538c6666");
  assert.equal(createHash("sha256").update(readFileSync("public/peso-mark.png")).digest("hex"), "1d70503fd35264a6765601816432db9d8ef0b77a0cfb37f1b8d30737966923df");
  await assertCircularPng(readFileSync("src/app/icon.png"), 64);
  await assertCircularPng(readFileSync("src/app/apple-icon.png"), 180);
  const ico = readFileSync("src/app/favicon.ico"); await assertCircularIco(ico);
  assert.deepEqual(createHash("sha256").update(readFileSync("tests/tupad-persistence/next-fixture/app/favicon.ico")).digest(), createHash("sha256").update(ico).digest());
  assert.equal(appMetadata.title, "e-PESO Mercedes"); assert.equal(appMetadata.applicationName, "e-PESO Mercedes");
});
test("production notification boundary has no persistence, realtime, credentials or arbitrary event endpoint", () => {
  const source = readFileSync("src/features/notifications/data.server.ts", "utf8");
  assert.match(source, /import "server-only"/); assert.doesNotMatch(source, /process\.env|fetch\(|getDatabase|createClient|\.channel\(|console\./);
  const client = readFileSync("src/features/notifications/notification-center.tsx", "utf8");
  assert.doesNotMatch(client, /localStorage|sessionStorage|fetch\(|auth\.admin|dangerouslySetInnerHTML/);
  const forms = readFileSync("src/components/records/record-form-fields.tsx", "utf8");
  assert.match(forms, /if \(result\.ok\) \{ if \(feedback\) notifyActionSuccess/);
  assert.match(readFileSync("src/app/globals.css", "utf8"), /prefers-reduced-motion: reduce/);
});

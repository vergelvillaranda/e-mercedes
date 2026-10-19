import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const css = readFileSync("src/app/globals.css", "utf8");
const motion = readFileSync("src/components/motion/surface.tsx", "utf8");
test("glass has solid-first, mobile frosting and reduced-transparency/high-contrast fallbacks", () => {
  assert.match(css, /\.glass-surface \{\s*background-color: var\(--card\)/);
  assert.match(css, /@supports \(backdrop-filter: blur\(1px\)\)/);
  assert.match(css, /\.glass-surface \{ background-color: var\(--glass-fill\); backdrop-filter: blur\(16px\)/);
  assert.match(css, /@media \(pointer: coarse\).*blur\(8px\)/);
  assert.match(css, /prefers-reduced-transparency: reduce/); assert.match(css, /prefers-contrast: more/); assert.match(css, /forced-colors: active/);
  assert.match(css, /backdrop-filter: none/);
  assert.match(css, /max-height: min\(90dvh, calc\(100dvh - 1\.5rem\)\)/);
});
test("new complementary colors live in central tokens, not program components", () => {
  for (const hex of ["#d8a7ad", "#6b999b", "#faf7f4", "#352d40", "#e6f0ef"]) assert.ok(css.includes(hex));
  for (const file of ["src/components/records/record-form-dialog.tsx", "src/components/records/record-detail-dialog.tsx", "src/components/tables/table-surface.tsx"]) {
    const source = readFileSync(file, "utf8"); assert.doesNotMatch(source, /glass-surface|backdrop-blur/); assert.match(source, /bg-card|DialogContent/);
  }
});
test("Motion keeps SSR visible, reads preferences after hydration and reveals once", () => {
  assert.match(motion, /useSyncExternalStore\(subscribe, client, server\)/); assert.match(motion, /preference\.addEventListener\("change", listener\)/);
  assert.match(motion, /initial=\{false\}/); assert.match(motion, /once: true/); assert.match(motion, /duration: enabled \? MOTION_DURATION\[kind\] : 0/);
  assert.doesNotMatch(motion, /setTimeout|setInterval|layoutId|stagger|opacity: 0[, }]/);
});
test("one official animation dependency is pinned without adding a second engine", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")); assert.equal(pkg.dependencies.motion, "14.3.0"); assert.equal(pkg.dependencies["framer-motion"], undefined);
  assert.match(motion, /LazyMotion/); assert.match(motion, /domAnimation/); assert.doesNotMatch(motion, /domMax/);
});
test("dashboard does not force unrelated heights and advanced panels are disclosed", () => {
  const source = readFileSync("src/features/dashboard/analytics-overview.tsx", "utf8");
  assert.match(source, /grid items-start/); assert.match(source, /panels\.slice\(0, 2\)/); assert.match(source, /<summary[^>]*>Additional/);
  const dashboard = readFileSync("src/features/dashboard/dashboard-workspace.tsx", "utf8");
  assert.match(dashboard, /dashboard-office-grid/); assert.match(dashboard, /activity=\{<ActivityFeed/); assert.match(dashboard, /About data availability/);
});
test("mobile menu keeps Base UI focus/scroll-lock ownership and closes on navigation", () => {
  const source = readFileSync("src/components/layout/app-shell.tsx", "utf8");
  assert.match(source, /<Sheet open=\{drawerOpen\}/); assert.match(source, /onNavigate=\{\(\) => setDrawerOpen\(false\)\}/);
  assert.match(source, /aria-label="Open navigation"[^]*className="size-11 lg:hidden"/); assert.doesNotMatch(source, /modal=\{false\}/);
});

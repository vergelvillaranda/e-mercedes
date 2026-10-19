import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const css = readFileSync("src/app/globals.css", "utf8");
export function themeTokens(dark = false) {
  const block = (name: string) => css.match(new RegExp(`${name} \\{([^}]+)\\}`))![1];
  const parse = (value: string) => Object.fromEntries([...value.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(match => [match[1], match[2].trim()]));
  const values = { ...parse(block(":root")), ...(dark ? parse(block("\\.dark")) : {}) };
  const resolve = (name: string): string => values[name].startsWith("var(") ? resolve(values[name].slice(4, -1)) : values[name];
  return resolve;
}
function rgb(hex: string) { assert.match(hex, /^#[\da-f]{6}$/i); return [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16)); }
export function contrast(a: string, b: string) {
  const luminance = (hex: string) => rgb(hex).map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
for (const dark of [false, true]) {
  for (const [foreground, background] of [["foreground", "background"], ["card-foreground", "card"], ["primary-foreground", "primary"], ["primary-foreground", "primary-hover"], ["secondary-foreground", "secondary"], ["muted-foreground", "muted"], ["muted-foreground", "card"], ["accent-foreground", "accent"], ["sidebar-foreground", "sidebar"], ["sidebar-accent-foreground", "sidebar-accent"], ["success-foreground", "success"], ["warning-foreground", "warning"], ["danger-foreground", "danger"], ["info-foreground", "info"]]) {
    test(`${dark ? "dark fallback" : "light"} ${foreground}/${background} text has AA contrast`, () => {
      const token = themeTokens(dark); assert.ok(contrast(token(`--${foreground}`), token(`--${background}`)) >= 4.5, `${foreground}/${background}`);
    });
  }
  for (const foreground of ["input", "ring", "chart-1", "chart-2", "chart-3", "chart-4", "chart-5"]) test(`${dark ? "dark fallback" : "light"} ${foreground} has visible control/chart contrast`, () => {
    const token = themeTokens(dark); assert.ok(contrast(token(`--${foreground}`), token("--card")) >= 3, foreground);
  });
}
test("approved brand colors are exact and semantic success/error do not alias Winery", () => {
  const token = themeTokens(); assert.equal(token("--primary"), "#7e212a"); assert.equal(token("--sidebar"), "#7e212a"); assert.equal(token("--secondary"), "#bfd9dc");
  assert.equal(token("--background"), "#f7fafa"); assert.notEqual(token("--success-foreground"), token("--primary")); assert.notEqual(token("--destructive"), token("--primary"));
  assert.ok(contrast("#ffffff", token("--sidebar")) >= 4.5); // Winery sidebar needs readable white text.
  assert.doesNotMatch(readFileSync("src/components/branding/peso-brand.tsx", "utf8"), /inverse && "text-white"|text-white\/75/);
});
test("topbar search has a distinct control boundary and Winery hover/focus without relying on glass contrast", () => {
  assert.match(css, /\.workspace-topbar \{ border: 1px solid color-mix\(in srgb, var\(--input\) 65%, var\(--card\)\)/);
  assert.match(css, /\.workspace-search \{ background: var\(--card\);[^}]*border-color: var\(--input\)/);
  assert.match(css, /\.workspace-search:hover, \.workspace-search:focus-visible \{ border-color: var\(--primary\)/);
  for (const dark of [false, true]) {
    const token = themeTokens(dark);
    assert.ok(contrast(token("--input"), token("--card")) >= 3);
    assert.ok(contrast(token("--primary"), token("--card")) >= 3);
  }
});
test("topbar search reserves shortcut width and truncates only its label inside the rounded boundary", () => {
  const source = readFileSync("src/components/layout/topbar.tsx", "utf8");
  assert.match(source, /workspace-search size-9 min-w-0 overflow-hidden/);
  assert.match(source, /<span className="hidden min-w-0 flex-1 truncate text-left text-xs xl:block">Search records/);
  assert.match(source, /<kbd\s+className="ml-auto hidden shrink-0 whitespace-nowrap/);
  assert.match(source, /md:px-3 xl:w-80/);
  assert.match(source, /aria-label="Open global search"/);
});
test("motion is preference-gated, finite, and outside form/authentication behavior", () => {
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)/); assert.match(css, /animation-name: none !important/);
  assert.match(css, /--motion-fast: 180ms/); assert.match(css, /--motion-chart: 500ms/);
  const motion = readFileSync("src/components/motion/surface.tsx", "utf8");
  assert.match(motion, /LazyMotion/); assert.match(motion, /prefers-reduced-motion/); assert.match(motion, /initial=\{false\}/);
  assert.match(motion, /viewport=\{\{ once: true/); assert.match(motion, /chart: 0\.5/);
  const charts = readFileSync("src/features/dashboard/analytics-panel.tsx", "utf8");
  assert.match(charts, /key=\{`\$\{panel.key\}-\$\{JSON.stringify\(points\)\}`\}/);
  assert.doesNotMatch(charts, /setInterval|setTimeout|requestAnimationFrame|useEffect/);
  assert.match(charts, /isAnimationActive=\{false\}/); // Single CSS reveal, no competing library tween.
});
test("toasts preserve click-through and semantic feedback while global theme reaches shared controls", () => {
  const source = readFileSync("src/components/ui/sonner.tsx", "utf8"); assert.match(source, /pointerEvents: "none"/); assert.match(source, /closeButton: "pointer-events-auto"/);
  assert.match(css, /data-type="success".*success-foreground/); assert.match(css, /data-type="error".*destructive/);
  for (const file of ["src/components/ui/button.tsx", "src/components/records/data-table.tsx", "src/components/ui/dialog.tsx", "src/components/ui/popover.tsx"]) assert.match(readFileSync(file, "utf8"), /primary|background|popover|muted/);
});

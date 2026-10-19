import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

/** Test-only source loader: stub the server-only import marker, not policy. */
export function dashboardServerSource() {
  function loadAnalytics(filename: string): unknown {
    const loaded = { exports: {} };
    const output = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    vm.runInThisContext("(function(require,module,exports){" + output + "\n})", { filename })((name: string) => {
      if (name === "server-only") return {};
      if (/^@\/features\/(tupad|spes|livelihood|ofw|tesda|job-seekers|job-referrals|cdsp|gip|arta)\/demo-data\.server$/.test(name)) return loadAnalytics(path.resolve("src", name.slice(2) + ".ts"));
      if (name === "./demo-records") return requireForTest(path.resolve(path.dirname(filename), "demo-records.ts"));
      const safe: Record<string, string> = { "@/lib/auth/policy": "src/lib/auth/policy.ts", "@/features/reports/model": "src/features/reports/model.ts", "./analytics-model": "src/features/dashboard/analytics-model.ts", "./dates": "src/features/dashboard/dates.ts" };
      if (!safe[name]) throw new Error("ANALYTICS_TEST_IMPORT_REFUSED");
      return requireForTest(path.resolve(safe[name]));
    }, loaded, loaded.exports);
    return loaded.exports;
  }
  const requireForTest = createRequire(import.meta.url), filename = path.resolve("src/features/dashboard/data.server.ts");
  const output = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  const localRequire = (name: string) => {
    if (name === "server-only") return {};
    if (name === "./analytics.server") return loadAnalytics(path.resolve("src/features/dashboard/analytics.server.ts"));
    const imports: Record<string, string> = { "@/db/catalog": "src/db/catalog.ts", "@/lib/auth/policy": "src/lib/auth/policy.ts", "./dates": "src/features/dashboard/dates.ts" };
    if (!imports[name]) throw new Error("DASHBOARD_TEST_IMPORT_REFUSED");
    return requireForTest(path.resolve(imports[name]));
  };
  vm.runInThisContext("(function(require,module,exports){" + output + "\n})", { filename })(localRequire, loaded, loaded.exports);
  return loaded.exports as typeof import("../../src/features/dashboard/data.server");
}

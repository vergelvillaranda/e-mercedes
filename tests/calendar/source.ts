import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

/** Mock only the RSC import marker, NEVER permission evaluation. */
export function calendarServerSource() {
  const requireForTest = createRequire(import.meta.url), filename = path.resolve("src/features/calendar/demo-data.server.ts");
  const output = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  const imports: Record<string, string> = { "@/features/dashboard/dates": "src/features/dashboard/dates.ts", "./access": "src/features/calendar/access.ts", "./model": "src/features/calendar/model.ts" };
  vm.runInThisContext("(function(require,module,exports){" + output + "\n})", { filename })((name: string) => {
    if (name === "server-only") return {};
    if (!imports[name]) throw new Error("CALENDAR_TEST_IMPORT_REFUSED");
    return requireForTest(path.resolve(imports[name]));
  }, loaded, loaded.exports);
  return loaded.exports as typeof import("../../src/features/calendar/demo-data.server");
}

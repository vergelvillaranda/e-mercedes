import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

/** Stub the server-only marker, not profile validation or authorization. No
 * Auth/DB/Storage adapter can be imported through this fixture's allowlist. */
export function profileServerSource() {
  const requireForTest = createRequire(import.meta.url), cache = new Map<string, unknown>();
  function load(name: string): unknown {
    if (cache.has(name)) return cache.get(name);
    const filename = path.resolve("src/features/profile", name + ".ts"), loaded = { exports: {} };
    cache.set(name,loaded.exports);
    const output = ts.transpileModule(readFileSync(filename,"utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    vm.runInThisContext("(function(require,module,exports){" + output + "\n})", { filename })((specifier: string) => {
      if (specifier === "server-only") return {};
      if (specifier === "./service.server") return load("service.server");
      const safe: Record<string,string> = { "./model": "src/features/profile/model.ts", "@/db/catalog": "src/db/catalog.ts", "@/lib/auth/policy": "src/lib/auth/policy.ts" };
      if (!safe[specifier]) throw new Error("PROFILE_TEST_IMPORT_REFUSED");
      return requireForTest(path.resolve(safe[specifier]));
    }, loaded, loaded.exports);
    return loaded.exports;
  }
  return { ...load("service.server") as typeof import("../../src/features/profile/service.server"),
    ...load("transport.server") as typeof import("../../src/features/profile/transport.server") };
}

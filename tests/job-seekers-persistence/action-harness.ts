/** Actual action + Origin source, mocked request identity and injected DB only.
 * This is NOT compiled Next transport or genuine provider authentication.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import type { Database } from "../../src/db/connection";
import { createJobSeekerPersistenceService } from "../../src/features/job-seekers/persistence/service";
import { getJobSeekerActionDatabase } from "../../src/features/job-seekers/persistence/action-runtime";

type Actions = typeof import("../../src/features/job-seekers/persistence/actions");
type Service = Pick<ReturnType<typeof createJobSeekerPersistenceService>, "createApplication" | "updateApplication">;
export function jobSeekerActionHarness(options: {
  user: () => Promise<{ id: string }>; headers?: Headers; database?: () => Promise<Database>;
  factory?: (dependencies: Parameters<typeof createJobSeekerPersistenceService>[0]) => Service;
}) {
  const requireForTest = createRequire(import.meta.url);
  function load(file: string): unknown {
    const filename = path.resolve("src/features/job-seekers/persistence", file);
    const output = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const loaded = { exports: {} };
    const localRequire = (specifier: string): unknown => {
      if (specifier === "server-only") return {};
      if (specifier === "next/headers") return { headers: async () => options.headers ?? new Headers({ host: "127.0.0.1:4325", origin: "http://127.0.0.1:4325" }) };
      if (specifier === "@/lib/auth/server") return { requireUser: options.user };
      if (specifier === "./action-origin") return load("action-origin.ts");
      if (specifier === "./action-runtime") return { getJobSeekerActionDatabase: options.database ?? getJobSeekerActionDatabase };
      if (specifier === "./service") return { createJobSeekerPersistenceService: options.factory ?? createJobSeekerPersistenceService };
      if (["./validation", "./errors"].includes(specifier)) return requireForTest(path.resolve(path.dirname(filename), specifier + ".ts"));
      throw new Error("JOB_SEEKERS_ACTION_TEST_IMPORT_REFUSED");
    };
    vm.runInThisContext("(function(require,module,exports){" + output + "\n})", { filename })(localRequire, loaded, loaded.exports);
    return loaded.exports;
  }
  return load("actions.ts") as Actions;
}

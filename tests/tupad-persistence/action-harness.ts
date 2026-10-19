/** Execute the actual action/Origin source without a compiled transport.
 * Only request headers, verified-identity provider and DB binding are injected.
 * Used for offline unit checks; compiled Next transport is tested separately.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import type { Database } from "../../src/db/connection";
import { createTupadPersistenceService } from "../../src/features/tupad/persistence/service";
import { getTupadActionDatabase } from "../../src/features/tupad/persistence/action-runtime";

type Actions = typeof import("../../src/features/tupad/persistence/actions");
type Service = Pick<ReturnType<typeof createTupadPersistenceService>,"createManual"|"updateManual">;
export function actionHarness(options:{
  headers?:Headers; user:()=>Promise<{id:string}>; database?:()=>Promise<Database>;
  factory?:(dependencies:Parameters<typeof createTupadPersistenceService>[0])=>Service;
}) {
  const req=createRequire(import.meta.url);
  function load(file:string):unknown {
    const filename=path.resolve("src/features/tupad/persistence",file);
    const output=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const loaded={exports:{}};
    const localRequire=(specifier:string):unknown=>{
      if(specifier==="server-only")return {};
      if(specifier==="next/headers")return {headers:async()=>options.headers??new Headers({host:"127.0.0.1:4320",origin:"http://127.0.0.1:4320"})};
      if(specifier==="@/lib/auth/server")return {requireUser:options.user};
      if(specifier==="./action-origin")return load("action-origin.ts");
      if(specifier==="./action-runtime")return {getTupadActionDatabase:options.database??getTupadActionDatabase};
      if(specifier==="./service")return {createTupadPersistenceService:options.factory??createTupadPersistenceService};
      if(specifier==="./validation"||specifier==="./errors")return req(path.resolve(path.dirname(filename),specifier+".ts"));
      throw new Error("ACTION_TEST_IMPORT_REFUSED");
    };
    vm.runInThisContext("(function(require,module,exports){"+output+"\n})",{filename})(localRequire,loaded,loaded.exports);
    return loaded.exports;
  }
  return load("actions.ts") as Actions;
}

import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
/** Stub ONLY the server-only marker for the standalone browser fixture.
 * Actual report validation, authorization, filtering and CSV are exercised. */
export function reportsServerSource(){
  const requireForTest=createRequire(import.meta.url),cache=new Map<string,unknown>();
  function load(filename:string):unknown{
    const cached=cache.get(filename);if(cached)return cached;
    const loaded={exports:{}};cache.set(filename,loaded.exports);
    const output=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    vm.runInThisContext("(function(require,module,exports){"+output+"\n})",{filename})((name:string)=>{
      if(name==="server-only")return {};
      if(["./service.server","./providers.server"].includes(name))return load(path.resolve("src/features/reports",name+".ts"));
      if(/^@\/features\/(tupad|spes|livelihood|ofw|tesda|job-seekers|job-referrals|cdsp|gip|arta)\/demo-data\.server$/.test(name))return load(path.resolve("src",name.slice(2)+".ts"));
      if(name==="./demo-records")return requireForTest(path.resolve(path.dirname(filename),"demo-records.ts"));
      const safe:Record<string,string>={"@/config/release":"src/config/release.ts","./model":"src/features/reports/model.ts","./csv":"src/features/reports/csv.ts","@/lib/auth/policy":"src/lib/auth/policy.ts","@/lib/auth/routes":"src/lib/auth/routes.ts","@/features/dashboard/dates":"src/features/dashboard/dates.ts","@/features/ofw-registry/access":"src/features/ofw-registry/access.ts"};
      if(!safe[name])throw new Error("REPORT_TEST_IMPORT_REFUSED");return requireForTest(path.resolve(safe[name]));
    },loaded,loaded.exports);return loaded.exports;
  }
  return {...load(path.resolve("src/features/reports/service.server.ts")) as typeof import("../../src/features/reports/service.server"),
    ...load(path.resolve("src/features/reports/transport.server.ts")) as typeof import("../../src/features/reports/transport.server")};
}

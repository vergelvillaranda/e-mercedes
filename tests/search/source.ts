import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

/** Test-only RSC marker adapter. Policy and search implementations are actual
 * source. No environment loader or database connector is allowed. */
export function searchServerSource() {
  const requireForTest=createRequire(import.meta.url),cache=new Map<string,unknown>();
  function load(filename:string):unknown {
    const cached=cache.get(filename);if(cached)return cached;
    const loaded={exports:{}};cache.set(filename,loaded.exports);
    const output=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    vm.runInThisContext("(function(require,module,exports){"+output+"\n})",{filename})((name:string)=>{
      if(name==="server-only")return {};
      if(["./service.server","./providers.server"].includes(name))return load(path.resolve("src/features/search",name+".ts"));
      if(/^@\/features\/(tupad|spes|livelihood|ofw|tesda|job-seekers|job-referrals|cdsp|gip|arta)\/demo-data\.server$/.test(name))return load(path.resolve("src",name.slice(2)+".ts"));
      if(name==="./demo-records")return requireForTest(path.resolve(path.dirname(filename),"demo-records.ts"));
      const safe:Record<string,string>={"@/config/release":"src/config/release.ts","./model":"src/features/search/model.ts","@/lib/auth/policy":"src/lib/auth/policy.ts","@/lib/auth/routes":"src/lib/auth/routes.ts","@/features/ofw-registry/access":"src/features/ofw-registry/access.ts"};
      if(!safe[name])throw new Error("SEARCH_TEST_IMPORT_REFUSED");
      return requireForTest(path.resolve(safe[name]));
    },loaded,loaded.exports);
    return loaded.exports;
  }
  return {...load(path.resolve("src/features/search/service.server.ts")) as typeof import("../../src/features/search/service.server"),
    ...load(path.resolve("src/features/search/transport.server.ts")) as typeof import("../../src/features/search/transport.server")};
}

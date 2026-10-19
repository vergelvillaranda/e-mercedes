import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

/** Only server-only markers are stubbed. Actual policy, schemas and fixtures
 * execute unchanged; DB, Auth Admin and outbound SDK imports are refused. */
export function usersServerSource() {
  const requireForTest=createRequire(import.meta.url),cache=new Map<string,unknown>();
  function load(name:string):unknown {
    if(cache.has(name))return cache.get(name);
    const filename=path.resolve("src/features/users",name+".ts"),loaded={exports:{}};cache.set(name,loaded.exports);
    const output=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    vm.runInThisContext("(function(require,module,exports){"+output+"\n})",{filename})((specifier:string)=>{
      if(specifier==="server-only")return {};
      if(["./service.server","./demo-data.server"].includes(specifier))return load(specifier.slice(2));
      const safe:Record<string,string>={"./model":"src/features/users/model.ts","@/db/catalog":"src/db/catalog.ts","@/lib/auth/policy":"src/lib/auth/policy.ts"};
      if(!safe[specifier])throw new Error("USERS_TEST_IMPORT_REFUSED");return requireForTest(path.resolve(safe[specifier]));
    },loaded,loaded.exports);return loaded.exports;
  }
  return {...load("service.server") as typeof import("../../src/features/users/service.server"),
    ...load("transport.server") as typeof import("../../src/features/users/transport.server"),
    ...load("demo-data.server") as typeof import("../../src/features/users/demo-data.server")};
}

/** Mocked catalog transport, NOT execution of PostgreSQL catalog SQL. */
import assert from "node:assert/strict";
import test from "node:test";
import type postgres from "postgres";
import { runtimeRights } from "../../src/db/integration/candidates";
import { verifyIsolatedRuntime, type RuntimeCatalogSnapshot } from "../../src/db/integration/runtime-gate";
import { IntegrationReadinessError } from "../../src/db/integration/configuration";
const approval={database:"sp_fixture_0123456789",role:"sp_runtime_0123456789"};
function fixture(options:{identity?:Record<string,unknown>;unsafe?:boolean;throwQuery?:boolean}={}){
  let begins=0,queries=0;
  const rights=runtimeRights(["spes"]),flags={safeRole:true,noMemberships:true,noOwnership:true,noDatabaseCreate:true,noOtherDatabaseCreate:true,noSchemaCreate:true,appUsage:true,noPrivateUsage:true,noAccessibleUserFunctions:true,noSequences:true,privateApiBoundary:true};
  const columns:RuntimeCatalogSnapshot["columns"]=Object.entries(rights).flatMap(([table,matrix])=>[...new Set(Object.values(matrix).flat())].flatMap(column=>["SELECT","INSERT","UPDATE","REFERENCES"].map(privilege=>({schema:"app",table,column,privilege,allowed:(matrix[privilege.toLowerCase() as "select"]??[]).includes(column),grantable:false}))));
  const client={options:{path:"/tmp/e-peso-lp-socket.H50yECIx/s/.s.PGSQL.5432",database:approval.database,user:approval.role,prepare:false},
    begin:async(mode:string,run:(tx:unknown)=>Promise<unknown>)=>{
      begins++;assert.equal(mode,"READ ONLY");
      return run(async(parts:TemplateStringsArray)=>{
        queries++;if(options.throwQuery)throw new Error("SYNTHETIC_PRIVATE_CATALOG_DIAGNOSTIC");const sql=parts.join("?");
        // Privilege names such as TRUNCATE occur as SQL string literals; they
        // are not statements. All four metadata statements must be SELECTs.
        assert.match(sql,/^\s*SELECT\b/);
        if(sql.includes("session_user AS login"))return [{db:approval.database,role:approval.role,login:approval.role,marker:"e_peso_lp_9ktimlx0",local:true,listen:"",version:170011,...options.identity}];
        if(sql.includes('AS "safeRole"')){
          // A WHERE predicate alone cannot prevent PostgreSQL from evaluating
          // the sequence-only function on ordinary tables (SQLSTATE 42809).
          assert.match(sql,/CASE WHEN c\.relkind='S' THEN has_sequence_privilege\(c\.oid,'USAGE,SELECT,UPDATE'\) ELSE false END/);
          assert.match(sql,/has_database_privilege\(current_database\(\),'CREATE'\)/);
          assert.doesNotMatch(sql,/CREATE,TEMP/);
          assert.match(sql,/nspname !~ '\^pg_'/);
          assert.match(sql,/has_schema_privilege\(n\.oid,'USAGE'\) AND has_function_privilege/);
          assert.match(sql,/has_schema_privilege\(n\.oid,'USAGE'\) AND CASE WHEN c\.relkind='S'/);
          return [{...flags,safeRole:!options.unsafe}];
        }
        if(sql.includes("has_column_privilege")){assert.match(sql,/has_schema_privilege\(n\.oid,'USAGE'\)/);return columns;}
        if(sql.includes("has_table_privilege")){assert.match(sql,/has_schema_privilege\(n\.oid,'USAGE'\)/);return Object.keys(rights).map(table=>({schema:"app",table,allowed:false}));}
        throw new Error("UNRECOGNIZED_MOCK_CATALOG_QUERY");
      });
    }};
  return {client:client as unknown as postgres.Sql,stats:()=>({begins,queries}),options};
}
test("catalog transport is read-only, freshly evaluated and never cached across operations",async()=>{
  const f=fixture();await verifyIsolatedRuntime(f.client,approval,["spes"]);assert.deepEqual(f.stats(),{begins:1,queries:4});
  f.options.unsafe=true;await assert.rejects(verifyIsolatedRuntime(f.client,approval,["spes"]),IntegrationReadinessError);assert.deepEqual(f.stats(),{begins:2,queries:8});
});
for(const [name,value] of [["db","wrong"],["role","owner"],["login","owner"],["marker","wrong"],["local",false],["listen","*"],["version",160000],["version",180000]] as const)
  test(`catalog identity mismatch ${name} stops before capability queries`,async()=>{const f=fixture({identity:{[name]:value}});await assert.rejects(verifyIsolatedRuntime(f.client,approval,["spes"]),IntegrationReadinessError);assert.equal(f.stats().queries,1);});
test("transport failures discard provider/driver message and cause",async()=>{
  const f=fixture({throwQuery:true});await assert.rejects(verifyIsolatedRuntime(f.client,approval,["spes"]),error=>error instanceof IntegrationReadinessError&&error.category==="unavailable"&&error.message==="INTEGRATION_RUNTIME_NOT_READY"&&!error.cause);
});

/** Operator dry run ONLY. No environment loader, DB connection, action, upload,
 * record export, screenshot, or real-source execution option. Run with
 * node --conditions=react-server --import tsx scripts/tupad-private-migration.ts --dry-run */
import { spawnSync } from "node:child_process";
import { preparePrivateTupadMigration } from "../src/features/tupad/management/private-migration";
let stage="INVOCATION";
try{
  if(process.argv.slice(2).join(" ")!=="--dry-run")throw new Error();
  const env:NodeJS.ProcessEnv={NODE_ENV:"test"};for(const key of ["PATH","HOME","LANG"])if(process.env[key])env[key]=process.env[key];
  stage="PRIVATE_SOURCE_READER";
  const read=spawnSync("python3",["scripts/lib/tupad_read_workbooks.py","--private-pipe-only"],{encoding:"utf8",maxBuffer:32*1024*1024,timeout:30000,env});
  if(read.error||read.status!==0)throw new Error();
  stage="SOURCE_RECONCILIATION";
  const plan=preparePrivateTupadMigration(JSON.parse(read.stdout),"operator-original");
  process.stdout.write(JSON.stringify({mode:"read-only dry run",sourceRecords:plan.rows.length,uniqueSourceReferences:new Set(plan.rows.map(row=>JSON.stringify([row.sourceFile,row.sourceSheet,row.sourceRow]))).size,beneficiaries:plan.rows.filter(row=>row.category==="Beneficiaries").length,applicants:plan.rows.filter(row=>row.category==="Applicants").length,warnings:plan.warnings,sourceCounts:plan.sourceCounts,reviewRequired:true,accepted:0,databaseAccess:false,personalValuesDisclosed:false})+"\n");
}catch(error){
  const safe=error instanceof Error&&["SOURCE_SET_REFUSED","SOURCE_FIELD_STORAGE_REVIEW_REQUIRED","SOURCE_REVIEW_REQUIRED","SOURCE_RECONCILIATION_REFUSED"].includes(error.message)?error.message:"REFUSED";
  process.stderr.write(JSON.stringify({code:"PRIVATE_TUPAD_MIGRATION_REFUSED",stage,reason:safe,databaseAccess:false,privateDetailsWithheld:true})+"\n");process.exitCode=1;
}

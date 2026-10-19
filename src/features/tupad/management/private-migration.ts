import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db/connection";
import { auditLogs } from "@/db/schema";
import { APPROVED_WORKBOOKS, type ImportedTupadRecord, type ImportWorkbook } from "../import/model";
import { parseTupadWorkbook } from "../import/parse";
import { TUPAD_SOURCE_BATCHES } from "./model";
import { tupadBatches, tupadImportRuns, tupadPeople, tupadRecords } from "./schema";
import { managedContext } from "./service";
import { assertProgramAccess } from "@/lib/auth/policy";

type Input={file:string;fingerprint:string;workbook:ImportWorkbook};
export type PrivateTupadPlan={sourceKind:"operator-original"|"synthetic";digest:string;artifacts:Record<string,string>;rows:ImportedTupadRecord[];warnings:number;sourceCounts:number[]};
const requiredCounts=[300,988,3195];
export function preparePrivateTupadMigration(inputs:Input[],sourceKind:PrivateTupadPlan["sourceKind"]):PrivateTupadPlan{
  if(inputs.length!==3||new Set(inputs.map(input=>input.file)).size!==3||!APPROVED_WORKBOOKS.every(file=>inputs.some(input=>input.file===file)))throw new Error("SOURCE_SET_REFUSED");
  const previews=APPROVED_WORKBOOKS.map(file=>{const source=inputs.find(input=>input.file===file)!;return parseTupadWorkbook(source.workbook,file,source.fingerprint,"2026-10-19T00:00:00Z");});
  const rows=previews.flatMap(preview=>preview.records),counts=previews.map(preview=>preview.records.length);
  const limits:Record<string,number>={firstName:120,middleName:120,lastName:120,extensionName:120,sex:120,contact:80,street:240,barangay:120,municipality:120,province:120,dependent:2048,tupadId:120};
  if(rows.some(row=>Object.entries(limits).some(([field,limit])=>(row.fields[field as keyof typeof row.fields]?.length??0)>limit)))throw new Error("SOURCE_FIELD_STORAGE_REVIEW_REQUIRED");
  if(new Set(rows.map(row=>JSON.stringify([row.sourceFile,row.sourceSheet,row.sourceRow]))).size!==rows.length||rows.some(row=>row.validation==="rejected"))throw new Error("SOURCE_REVIEW_REQUIRED");
  if(sourceKind==="operator-original"&&(JSON.stringify(counts)!==JSON.stringify(requiredCounts)||rows.filter(row=>row.category==="Beneficiaries").length!==4439||rows.filter(row=>row.category==="Applicants").length!==44||rows.filter(row=>row.validation==="warning").length!==371))throw new Error("SOURCE_RECONCILIATION_REFUSED");
  if(sourceKind==="synthetic"&&!rows.every(row=>row.fields.firstName?.startsWith("Fictional")))throw new Error("SYNTHETIC_SOURCE_REQUIRED");
  // Fingerprints are source artifact integrity, not hashes of guessed identity.
  // The digest is internal, never emitted by the operator CLI or error logger.
  const digest=createHash("sha256").update(JSON.stringify(inputs.map(({file,fingerprint})=>[file,fingerprint]).sort())).digest("hex");
  return {sourceKind,digest,artifacts:Object.fromEntries(inputs.map(input=>[input.file,input.fingerprint])),rows,warnings:rows.filter(row=>row.validation==="warning").length,sourceCounts:counts};
}

/** Disposable-only execution seam. There is intentionally NO actual-source
 * execute CLI or hosted connection loader in T3. All rows/audits commit together.
 * No person matching, payroll inference, or mutable source provenance. */
export async function applySyntheticTupadMigration(db:Database,plan:PrivateTupadPlan,actorId:string,reviewWarnings:boolean){
  if(plan.sourceKind!=="synthetic"||!plan.rows.every(row=>row.fields.firstName?.startsWith("Fictional")))throw new Error("ACTUAL_SOURCE_WRITES_NOT_AUTHORIZED");
  if(plan.warnings&&!reviewWarnings)throw new Error("WARNING_REVIEW_REQUIRED");
  return db.transaction(async tx=>{
    const identity=await tx.execute(sql`SELECT current_database() AS db,current_setting('cluster_name') AS marker,inet_server_addr() IS NULL AS local,current_setting('listen_addresses') AS listen`);
    const target=identity[0] as {db:string;marker:string;local:boolean;listen:string};
    if(!/^t3_fixture_[a-f0-9]{10}$/.test(target.db)||target.marker!=="epeso_t3_disposable"||!target.local||target.listen!=="")throw new Error("DISPOSABLE_TARGET_REFUSED");
    const context=await managedContext(tx,actorId);assertProgramAccess(context,"TUPAD","tupad.import");
    if(context.role.key!=="SUPER_ADMIN")throw new Error("PRIVATE_OPERATOR_AUTHORIZATION_REQUIRED");
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${plan.digest},0))`);
    const [previous]=await tx.select().from(tupadImportRuns).where(eq(tupadImportRuns.manifestDigest,plan.digest));
    if(previous){
      const [count]=await tx.select({n:sql<number>`count(*)::int`}).from(tupadRecords).where(eq(tupadRecords.importRunId,previous.id));
      if(count.n!==plan.rows.length||previous.records!==plan.rows.length||previous.warnings!==plan.warnings)throw new Error("INCOMPLETE_IMPORT_REFUSED");
      return {alreadyApplied:true,records:count.n};
    }
    const conflicting=await tx.select({id:tupadRecords.id}).from(tupadRecords).where(inArray(tupadRecords.sourceFile,[...APPROVED_WORKBOOKS])).limit(1);
    if(conflicting.length)throw new Error("EXISTING_SOURCE_IMPORT_REQUIRES_REVIEW");
    const runId=randomUUID();
    await tx.insert(tupadImportRuns).values({id:runId,manifestDigest:plan.digest,records:plan.rows.length,warnings:plan.warnings,actorId});
    for(const row of plan.rows){
      const batch=TUPAD_SOURCE_BATCHES.find(batch=>batch.file===row.sourceFile&&batch.year===row.year);
      if(!batch)throw new Error("BATCH_REFUSED");
      const [storedBatch]=await tx.select().from(tupadBatches).where(eq(tupadBatches.id,batch.id));
      if(!storedBatch||storedBatch.year!==row.year||storedBatch.sourceFile!==row.sourceFile||storedBatch.label!==batch.label)throw new Error("BATCH_REFUSED");
      const f=row.fields;
      const [person]=await tx.insert(tupadPeople).values({firstName:f.firstName,middleName:f.middleName,lastName:f.lastName,extensionName:f.extensionName,sex:f.sex,birthdate:f.birthdate,contact:f.contact,street:f.street,barangay:f.barangay,municipality:f.municipality,province:f.province,dependent:f.dependent,createdBy:actorId}).returning({id:tupadPeople.id});
      const [record]=await tx.insert(tupadRecords).values({personId:person.id,batchId:batch.id,year:row.year,category:row.category,
        participationKind:row.participation==="Didn't Work"?"DIDNT_WORK":row.participation==="Historical registry"?"HISTORICAL_REGISTRY":"PAYROLL_WORKSHEET",
        workflowStatus:null,paymentStatus:null,registrationState:null,tupadId:f.tupadId,daysWorked:f.daysWorked===null?null:Number(f.daysWorked),dailyWage:f.dailyWage,totalAmount:f.totalAmount,
        sourceFile:row.sourceFile,sourceSheet:row.sourceSheet,sourceRow:row.sourceRow,sourceArtifactSha256:plan.artifacts[row.sourceFile],
        importRunId:runId,validationDisposition:row.validation==="warning"?"warning":"valid",validationIssues:row.issues,createdBy:actorId,updatedBy:actorId,
      }).returning({id:tupadRecords.id});
      await tx.insert(auditLogs).values({actorKind:"USER",actorUserId:actorId,action:"IMPORT",entityType:"tupad_records",entityId:record.id,metadata:{source:"tupad_private_migration",version:1,warning:row.validation==="warning"}});
    }
    return {alreadyApplied:false,records:plan.rows.length};
  });
}

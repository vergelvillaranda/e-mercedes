import "server-only";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { z } from "zod";
import { eq, inArray, sql } from "drizzle-orm";
import * as foundation from "@/db/schema";
import { AccessError, assertProgramAccess } from "@/lib/auth/policy";
import type { AuthenticatedUser } from "@/lib/auth/types";
import type { TupadTransaction } from "../persistence/repository";
import { sanitizeTupadFailure } from "../persistence/errors";
import { managedContext } from "./service";
import { tupadBatches, tupadImportRuns, tupadPeople, tupadRecords } from "./schema";
import { TUPAD_SOURCE_BATCHES } from "./model";
import type { PrivateTupadPlan } from "./private-migration";
import { assertPrivatePlan, PrivateImportError, privateIssueDigest, privateReviewSchema, privateSourceKey, selectPrivateImport, type PrivateReview } from "./private-import-review";
import { verifyPrivateImportCatalog, verifyPrivateImportTarget, type DisposableImportTarget } from "./private-import-gate";

type Dependencies={client:postgres.Sql;target:DisposableImportTarget;root:string;getVerifiedUser:()=>Promise<AuthenticatedUser>};
type Result<T>={ok:true;data:T}|{ok:false;error:PrivateImportError["code"]};
type ImportSummary={alreadyApplied:boolean;imported:number;deferred:number;sourceRecords:number};
/** Private CLI/service module, never a Server Action or HTTP handler. No env,
 * hosted connector, upload, plain-data file output, or privileged fallback.
 * All SQL writes below remain behind the disposable-only target gate. */
export function createPrivateTupadImporter({client,target,root,getVerifiedUser}:Dependencies) {
  async function run<T>(plan:PrivateTupadPlan,work:(tx:TupadTransaction,actorId:string)=>Promise<T>):Promise<Result<T>> {
    try {
      assertPrivatePlan(plan); // refuses ALL actual-source execution before DB traffic
      await verifyPrivateImportTarget(client,target,root);
      const user=await getVerifiedUser();
      if(!z.uuid().safeParse(user.id).success)throw new PrivateImportError("authorization");
      const data=await drizzle(client,{schema:foundation,logger:false}).transaction(async tx=>{
        await tx.execute(sql`SET LOCAL lock_timeout='3s'`);
        await tx.execute(sql`SET LOCAL statement_timeout='30s'`);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('epeso:tupad-private-import',0))`);
        await verifyPrivateImportCatalog(tx,target);
        assertPrivatePlan(plan); // also catches mutation during an async authorization boundary
        const context=await managedContext(tx,user.id);
        assertProgramAccess(context,"TUPAD","tupad.import");
        if(context.role.key!=="SUPER_ADMIN")throw new PrivateImportError("authorization");
        const result=await work(tx,user.id);
        assertPrivatePlan(plan); // no source mutation can commit across awaited writes
        return result;
      },{isolationLevel:"serializable"});
      return {ok:true,data};
    }catch(error){
      // Never return/log driver objects, SQL, params, reason, source cells or causes.
      const category=sanitizeTupadFailure(error);
      return {ok:false,error:error instanceof PrivateImportError?error.code:error instanceof AccessError?"authorization":category==='conflict'||category==='duplicate'?"conflict":"unavailable"};
    }
  }
  return {
    async review(plan:PrivateTupadPlan,input:unknown):Promise<Result<{revision:number}>> {
      const parsed=privateReviewSchema.safeParse(input);if(!parsed.success)return {ok:false,error:"validation"};
      return run(plan,async(tx,actorId)=>{
        const data=parsed.data,key=privateSourceKey(data),row=plan.rows.find(row=>privateSourceKey(row)===key);
        if(!row||row.validation!=="warning")throw new PrivateImportError("review");
        if((await tx.execute(sql`SELECT manifest_digest FROM app.tupad_private_import_executions WHERE manifest_digest=${plan.digest}`)).length)throw new PrivateImportError("conflict");
        const previous=await tx.execute(sql`SELECT revision FROM app.tupad_import_review_events WHERE manifest_digest=${plan.digest} AND source_file=${row.sourceFile} AND source_sheet=${row.sourceSheet} AND source_row=${row.sourceRow} ORDER BY revision DESC LIMIT 1`);
        if((previous[0]?.revision??0)!==data.expectedRevision)throw new PrivateImportError("conflict");
        const revision=data.expectedRevision+1;
        await tx.execute(sql`INSERT INTO app.tupad_import_review_events (request_id,manifest_digest,source_file,source_artifact_sha256,source_sheet,source_row,issue_digest,revision,disposition,reviewer_id,reason)
          VALUES (${data.requestId},${plan.digest},${row.sourceFile},${plan.artifacts[row.sourceFile]},${row.sourceSheet},${row.sourceRow},${privateIssueDigest(row)},${revision},${data.disposition},${actorId},${data.reason})`);
        await tx.insert(foundation.auditLogs).values({actorKind:"USER",actorUserId:actorId,action:"UPDATE",entityType:"tupad_import_review",entityId:data.requestId,metadata:{source:"tupad_private_review",disposition:data.disposition,revision}});
        return {revision};
      });
    },
    async execute(plan:PrivateTupadPlan,input:unknown):Promise<Result<ImportSummary>> {
      const parsed=z.object({requestId:z.uuid(),confirm:z.literal("IMPORT REVIEWED SOURCE ROWS")}).strict().safeParse(input);
      if(!parsed.success)return {ok:false,error:"validation"};
      return run(plan,async(tx,actorId)=>{
        const db=tx;
        const reviews=await tx.execute<PrivateReview>(sql`SELECT request_id,source_file,source_sheet,source_row,source_artifact_sha256,issue_digest,revision,disposition FROM app.tupad_import_review_events WHERE manifest_digest=${plan.digest}`);
        const selected=selectPrivateImport(plan,reviews);
        const [previous]=await tx.execute<{run_id:string;selection_digest:string;source_records:number;imported:number;deferred:number}>(sql`SELECT run_id,selection_digest,source_records,imported,deferred FROM app.tupad_private_import_executions WHERE manifest_digest=${plan.digest}`);
        const reconcile=async(runId:string)=>{
          const stored=await db.select().from(tupadRecords).where(eq(tupadRecords.importRunId,runId));
          const ledger=await tx.execute<{source_file:string;source_artifact_sha256:string;source_sheet:string;source_row:number;disposition:string;review_request_id:string|null;record_id:string|null}>(sql`SELECT source_file,source_artifact_sha256,source_sheet,source_row,disposition,review_request_id,record_id FROM app.tupad_private_import_rows WHERE manifest_digest=${plan.digest}`);
          const people=stored.length?await db.select().from(tupadPeople).where(inArray(tupadPeople.id,stored.map(row=>row.personId))):[];
          const bySource=new Map(stored.map(row=>[privateSourceKey({sourceFile:row.sourceFile!,sourceSheet:row.sourceSheet!,sourceRow:row.sourceRow!}),row]));
          const byLedger=new Map(ledger.map(row=>[privateSourceKey({sourceFile:row.source_file,sourceSheet:row.source_sheet,sourceRow:row.source_row}),row]));
          if(stored.length!==selected.imported||ledger.length!==plan.rows.length||bySource.size!==stored.length||byLedger.size!==ledger.length)throw new PrivateImportError("reconciliation");
          for(const item of selected.selection){
            const key=privateSourceKey(item.row),entry=byLedger.get(key),record=bySource.get(key);
            if(!entry||entry.disposition!==item.disposition||entry.source_artifact_sha256!==plan.artifacts[item.row.sourceFile]||entry.review_request_id!==(item.review?.request_id??null))throw new PrivateImportError("reconciliation");
            if(item.disposition==='deferred'){if(record||entry.record_id!==null)throw new PrivateImportError("reconciliation");continue;}
            const batch=TUPAD_SOURCE_BATCHES.find(batch=>batch.file===item.row.sourceFile&&batch.year===item.row.year);
            const kind=item.row.participation==="Didn't Work"?"DIDNT_WORK":item.row.participation==="Historical registry"?"HISTORICAL_REGISTRY":"PAYROLL_WORKSHEET";
            if(!record||entry.record_id!==record.id||record.batchId!==batch?.id||record.year!==item.row.year||record.category!==item.row.category||record.participationKind!==kind||record.workflowStatus!==null||record.applicationDecision!==null||record.paymentStatus!==null||record.registrationState!==null||record.sourceArtifactSha256!==plan.artifacts[item.row.sourceFile]||record.submissionId!==null||record.validationDisposition!==item.row.validation||JSON.stringify(record.validationIssues)!==JSON.stringify(item.row.issues))throw new PrivateImportError("reconciliation");
            const person=people.find(person=>person.id===record.personId),fields=item.row.fields;
            if(!person||["firstName","middleName","lastName","extensionName","sex","birthdate","contact","street","barangay","municipality","province","dependent"].some(field=>person[field as keyof typeof person]!==fields[field as keyof typeof fields])||record.tupadId!==fields.tupadId||record.daysWorked!==(fields.daysWorked===null?null:Number(fields.daysWorked))||record.dailyWage!==fields.dailyWage||record.totalAmount!==fields.totalAmount)throw new PrivateImportError("reconciliation");
          }
        };
        if(previous){
          if(previous.selection_digest!==selected.digest||previous.source_records!==plan.rows.length||previous.imported!==selected.imported||previous.deferred!==selected.deferred)throw new PrivateImportError("conflict");
          await reconcile(previous.run_id);
          return {alreadyApplied:true,imported:selected.imported,deferred:selected.deferred,sourceRecords:plan.rows.length};
        }
        const conflicting=await tx.execute(sql`SELECT id FROM app.tupad_records WHERE source_file IN ('2026Record300_292.xlsx','2026Record988_952.xlsx','2024and2025_fromDOLE.xlsx') LIMIT 1`);
        const executed=await tx.execute(sql`SELECT manifest_digest FROM app.tupad_private_import_executions LIMIT 1`);
        if(conflicting.length||executed.length)throw new PrivateImportError("conflict");
        const batches=await db.select().from(tupadBatches);
        if(batches.length!==4||TUPAD_SOURCE_BATCHES.some(expected=>!batches.some(batch=>batch.id===expected.id&&batch.year===expected.year&&batch.label===expected.label&&batch.sourceFile===expected.file&&batch.officialBatchNumber===null)))throw new PrivateImportError("source");
        const runId=randomUUID();
        await db.insert(tupadImportRuns).values({id:runId,manifestDigest:plan.digest,records:selected.imported,warnings:selected.selection.filter(item=>item.disposition==='imported'&&item.row.validation==='warning').length,actorId});
        await tx.execute(sql`INSERT INTO app.tupad_private_import_executions (manifest_digest,run_id,request_id,selection_digest,source_records,imported,deferred,actor_id) VALUES (${plan.digest},${runId},${parsed.data.requestId},${selected.digest},${plan.rows.length},${selected.imported},${selected.deferred},${actorId})`);
        for(const item of selected.selection){
          const row=item.row,f=row.fields;
          let recordId:string|null=null;
          if(item.disposition==='imported'){
            const batch=TUPAD_SOURCE_BATCHES.find(batch=>batch.file===row.sourceFile&&batch.year===row.year)!;
            const [person]=await db.insert(tupadPeople).values({firstName:f.firstName,middleName:f.middleName,lastName:f.lastName,extensionName:f.extensionName,sex:f.sex,birthdate:f.birthdate,contact:f.contact,street:f.street,barangay:f.barangay,municipality:f.municipality,province:f.province,dependent:f.dependent,createdBy:actorId}).returning({id:tupadPeople.id});
            const [record]=await db.insert(tupadRecords).values({personId:person.id,batchId:batch.id,year:row.year,category:row.category,participationKind:row.participation==="Didn't Work"?"DIDNT_WORK":row.participation==="Historical registry"?"HISTORICAL_REGISTRY":"PAYROLL_WORKSHEET",workflowStatus:null,applicationDecision:null,paymentStatus:null,registrationState:null,tupadId:f.tupadId,daysWorked:f.daysWorked===null?null:Number(f.daysWorked),dailyWage:f.dailyWage,totalAmount:f.totalAmount,sourceFile:row.sourceFile,sourceSheet:row.sourceSheet,sourceRow:row.sourceRow,sourceArtifactSha256:plan.artifacts[row.sourceFile],importRunId:runId,validationDisposition:row.validation as "valid"|"warning",validationIssues:row.issues,createdBy:actorId,updatedBy:actorId}).returning({id:tupadRecords.id});
            recordId=record.id;
            await db.insert(foundation.auditLogs).values({actorKind:"USER",actorUserId:actorId,action:"IMPORT",entityType:"tupad_records",entityId:record.id,metadata:{source:"tupad_private_import",warning:row.validation==='warning',version:1}});
          }
          await tx.execute(sql`INSERT INTO app.tupad_private_import_rows (manifest_digest,source_file,source_artifact_sha256,source_sheet,source_row,disposition,review_request_id,record_id) VALUES (${plan.digest},${row.sourceFile},${plan.artifacts[row.sourceFile]},${row.sourceSheet},${row.sourceRow},${item.disposition},${item.review?.request_id??null},${recordId})`);
        }
        await reconcile(runId);
        return {alreadyApplied:false,imported:selected.imported,deferred:selected.deferred,sourceRecords:plan.rows.length};
      });
    },
  };
}

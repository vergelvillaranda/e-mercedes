import "server-only";
import { applicationNamespace } from "@/db/namespace";
import { and, asc, desc, eq, ilike, isNull, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import type { TupadTransaction } from "../persistence/repository";
import type { TupadCategory } from "./model";
import type { tupadListQuery } from "./read-model";
import * as defaultTables from "./schema";

import { activeTupadRecord } from "./active-record.server";

export function createTupadReadRepository(tx:TupadTransaction, options:{tables?:Pick<typeof defaultTables,"tupadRecords"|"tupadPeople"|"tupadBatches"|"tupadApplicationDecisions">;historicalOnly?:boolean}={}){
const {tupadRecords:records,tupadPeople:people,tupadBatches:batches,tupadApplicationDecisions:decisions}=options.tables??defaultTables;
const fullName=sql<string>`concat_ws(' ',${people.firstName},${people.middleName},${people.lastName},${people.extensionName})`;
const summary={id:records.id,personId:records.personId,tupadId:records.tupadId,fullName,firstName:people.firstName,middleName:people.middleName,lastName:people.lastName,extensionName:people.extensionName,barangay:people.barangay,municipality:people.municipality,year:records.year,batchId:records.batchId,batchLabel:batches.label,category:records.category,applicationDecision:records.applicationDecision,workflowStatus:records.workflowStatus,participationKind:records.participationKind,daysWorked:records.daysWorked,validationDisposition:records.validationDisposition,version:records.version};
const detail={...summary,firstName:people.firstName,middleName:people.middleName,lastName:people.lastName,extensionName:people.extensionName,sex:people.sex,birthdate:people.birthdate,contact:people.contact,street:people.street,province:people.province,dailyWage:records.dailyWage,totalAmount:records.totalAmount,officialBatchNumber:batches.officialBatchNumber,sourceFile:records.sourceFile,sourceSheet:records.sourceSheet,sourceRow:records.sourceRow};
/** Same directory projection as managedDirectory, without rewriting source
 * category or inventing decisions for historical PAYROLL/DIDNT WORK/registry. */
const directoryWhere=(directory:TupadCategory)=>and(options.historicalOnly?ne(records.participationKind,"MANUAL_ENTRY"):activeTupadRecord(records.id),directory==="Beneficiaries"?or(eq(records.category,"Beneficiaries"),eq(records.applicationDecision,"Approved")):and(eq(records.category,"Applicants"),or(isNull(records.applicationDecision),ne(records.applicationDecision,"Approved"))));
  const joined=()=>tx.select(summary).from(records).innerJoin(people,eq(records.personId,people.id)).innerJoin(batches,and(eq(records.batchId,batches.id),eq(records.year,batches.year)));
  return {
    async listAll(directory: TupadCategory){
      return joined().where(directoryWhere(directory)).orderBy(asc(fullName),asc(records.id));
    },
    async list(input:z.infer<typeof tupadListQuery>){
      const pattern=`%${input.search.replace(/[\\%_]/g,"\\$&")}%`;
      const where=and(directoryWhere(input.directory),input.year?eq(records.year,input.year):undefined,input.batchId?eq(records.batchId,input.batchId):undefined,
        input.decision==="unrecorded"?isNull(records.applicationDecision):input.decision?eq(records.applicationDecision,input.decision):undefined,
        input.workflowStatus?eq(records.workflowStatus,input.workflowStatus):undefined,
        input.search?or(...[
          fullName, records.tupadId, people.street, people.barangay, people.municipality, people.province,
          people.contact, people.sex, batches.label, batches.officialBatchNumber,
          records.category, records.participationKind, records.applicationDecision,
          records.sourceFile, records.sourceSheet,
          sql<string>`${people.birthdate}::text`, sql<string>`${records.year}::text`,
          sql<string>`${records.workflowStatus}::text`, sql<string>`${records.daysWorked}::text`,
          sql<string>`${records.dailyWage}::text`, sql<string>`${records.totalAmount}::text`,
        ].map(field=>ilike(field,pattern))):undefined);
      const sort={fullName,tupadId:records.tupadId,year:records.year,createdAt:records.createdAt,batch:batches.label,workflow:records.workflowStatus,decision:records.applicationDecision,days:records.daysWorked,review:records.validationDisposition}[input.sort],direction=input.direction==="asc"?asc:desc;
      const rows=await joined().where(where).orderBy(direction(sort),asc(records.id)).limit(input.pageSize).offset((input.page-1)*input.pageSize);
      const [count]=await tx.select({total:sql<number>`count(*)::int`}).from(records).innerJoin(people,eq(records.personId,people.id)).innerJoin(batches,and(eq(records.batchId,batches.id),eq(records.year,batches.year))).where(where);
      return {rows,total:count.total,page:input.page,pageSize:input.pageSize};
    },
    async get(id:string,directory:TupadCategory,includeHistory=true,options:{actor?:boolean;dependent?:boolean;issues?:boolean}={}){
      const [record]=await tx.select({...detail,...(options.issues?{validationIssues:records.validationIssues}:{}),...(options.dependent?{dependent:people.dependent}:{})}).from(records).innerJoin(people,eq(records.personId,people.id)).innerJoin(batches,and(eq(records.batchId,batches.id),eq(records.year,batches.year))).where(and(eq(records.id,id),directoryWhere(directory))).limit(1);
      if(!record)return null;
      const history=includeHistory?await tx.select({requestId:decisions.requestId,...(options.actor?{actor:decisions.actorId}:{}),from:decisions.fromDecision,to:decisions.toDecision,reason:decisions.reason,version:decisions.recordVersion,at:decisions.decidedAt}).from(decisions).where(eq(decisions.recordId,id)).orderBy(asc(decisions.recordVersion),asc(decisions.requestId)):[];
      return {...record,paymentStatus:null,registrationState:null,decisionHistory:history,historyAvailable:includeHistory};
    },
  };
}

/** Column grants must work without granting SELECT on the whole table. */
export async function getTupadDetailAccess(tx:TupadTransaction) {
  const [rights]=await tx.execute<{history:boolean;dependent:boolean}>(sql`SELECT
    (SELECT bool_and(has_column_privilege(current_user,${`${applicationNamespace}.tupad_application_decisions`},name,'SELECT'))
      FROM unnest(ARRAY['request_id','record_id','from_decision','to_decision','reason','actor_id','record_version','created_at']) AS required(name)) AS history,
    has_column_privilege(current_user,${`${applicationNamespace}.tupad_people`},'dependent','SELECT') AS dependent`);
  return rights;
}

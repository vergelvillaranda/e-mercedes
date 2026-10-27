import "server-only";
import { and, asc, desc, eq, ilike, isNull, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import type { TupadTransaction } from "../persistence/repository";
import type { TupadCategory } from "./model";
import type { tupadListQuery } from "./read-model";
import { tupadRecords as records, tupadPeople as people, tupadBatches as batches, tupadApplicationDecisions as decisions } from "./schema";

const fullName=sql<string>`concat_ws(' ',${people.firstName},${people.middleName},${people.lastName},${people.extensionName})`;
const summary={id:records.id,tupadId:records.tupadId,fullName,firstName:people.firstName,middleName:people.middleName,lastName:people.lastName,extensionName:people.extensionName,barangay:people.barangay,municipality:people.municipality,year:records.year,batchId:records.batchId,batchLabel:batches.label,category:records.category,applicationDecision:records.applicationDecision,workflowStatus:records.workflowStatus,participationKind:records.participationKind,daysWorked:records.daysWorked,validationDisposition:records.validationDisposition,version:records.version};
const detail={...summary,firstName:people.firstName,middleName:people.middleName,lastName:people.lastName,extensionName:people.extensionName,sex:people.sex,birthdate:people.birthdate,contact:people.contact,street:people.street,province:people.province,dailyWage:records.dailyWage,totalAmount:records.totalAmount,paymentStatus:records.paymentStatus,registrationState:records.registrationState,officialBatchNumber:batches.officialBatchNumber,sourceFile:records.sourceFile,sourceSheet:records.sourceSheet,sourceRow:records.sourceRow};
/** Same directory projection as managedDirectory, without rewriting source
 * category or inventing decisions for historical PAYROLL/DIDNT WORK/registry. */
const directoryWhere=(directory:TupadCategory)=>directory==="Beneficiaries"?or(eq(records.category,"Beneficiaries"),eq(records.applicationDecision,"Approved")):and(eq(records.category,"Applicants"),or(isNull(records.applicationDecision),ne(records.applicationDecision,"Approved")));
export function createTupadReadRepository(tx:TupadTransaction){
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
        input.search?or(ilike(fullName,pattern),ilike(records.tupadId,pattern),ilike(people.barangay,pattern),ilike(people.municipality,pattern),ilike(sql<string>`${records.year}::text`,pattern)):undefined);
      const sort={fullName,tupadId:records.tupadId,year:records.year,createdAt:records.createdAt}[input.sort],direction=input.direction==="asc"?asc:desc;
      const rows=await joined().where(where).orderBy(direction(sort),asc(records.id)).limit(input.pageSize).offset((input.page-1)*input.pageSize);
      const [count]=await tx.select({total:sql<number>`count(*)::int`}).from(records).innerJoin(people,eq(records.personId,people.id)).innerJoin(batches,and(eq(records.batchId,batches.id),eq(records.year,batches.year))).where(where);
      return {rows,total:count.total,page:input.page,pageSize:input.pageSize};
    },
    async get(id:string,directory:TupadCategory){
      const [record]=await tx.select(detail).from(records).innerJoin(people,eq(records.personId,people.id)).innerJoin(batches,and(eq(records.batchId,batches.id),eq(records.year,batches.year))).where(and(eq(records.id,id),directoryWhere(directory))).limit(1);
      if(!record)return null;
      const history=await tx.select({from:decisions.fromDecision,to:decisions.toDecision,reason:decisions.reason,version:decisions.recordVersion,at:decisions.decidedAt}).from(decisions).where(eq(decisions.recordId,id)).orderBy(asc(decisions.recordVersion),asc(decisions.requestId));
      return {...record,decisionHistory:history};
    },
  };
}

import {spesApprovalEnabled} from "./approval.server";
import {activeSpesRecord} from "./active-record.server";
import "server-only";
import { and, asc, desc, eq, ilike,isNull,or,sql } from "drizzle-orm";
import { applicationTable } from "@/db/namespace-sql";
import type { z } from "zod";
import type { Database } from "@/db/connection";
import { spesApplications as records } from "./schema";
import type { listSchema } from "./validation";

export type SpesTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
// Explicit five-field DTO; no actor IDs, submission UUIDs or arbitrary columns.
export const spesReadProjection = { id: records.id, studentName: records.studentName, school: records.school,
  assignedEmployer: records.assignedEmployer, allowance: records.allowance,
  applicationStatus: records.applicationStatus, version: records.version,
  directory:records.directory,programYear:records.programYear,course:records.course,yearLevel:records.yearLevel,contact:records.contact,gender:records.gender,age:records.age,address:records.address,barangay:records.barangay,
  parentsOccupation:records.parentsOccupation,parentsIncome:records.parentsIncome,familyAbroad:records.familyAbroad,
  sourceFile:records.sourceFile,sourceSheet:records.sourceSheet,sourceRow:records.sourceRow,sourceNumber:records.sourceNumber,sourceSha256:records.sourceSha256,needsReview:records.needsReview };
const projection={...spesReadProjection,
 approved:spesApprovalEnabled()?sql<boolean>`EXISTS(SELECT 1 FROM ${applicationTable('spes_approvals')} a WHERE a.record_id=${records.id})`:sql<boolean>`false`,
 approvedAt:spesApprovalEnabled()?sql<string|null>`(SELECT a.approved_at::text FROM ${applicationTable('spes_approvals')} a WHERE a.record_id=${records.id})`:sql<string|null>`NULL`,
 approvedBy:spesApprovalEnabled()?sql<string|null>`(SELECT p.full_name FROM ${applicationTable('spes_approvals')} a JOIN ${applicationTable('profiles')} p ON p.id=a.actor_id WHERE a.record_id=${records.id})`:sql<string|null>`NULL`,
};

/** Internal parameterized SQL adapter; the service owns all authorization. */
export function createSpesRepository(tx: SpesTransaction) {
  return {
    async insert(values: typeof records.$inferInsert) {
      const entries=Object.entries(values).filter(([,v])=>v!==undefined);
      const names=entries.map(([key])=>sql.identifier(key.replace(/[A-Z]/g,c=>'_'+c.toLowerCase())));
      const [result]=await tx.execute<{id:string;version:number}>(sql`INSERT INTO ${applicationTable("spes_applications")} (${sql.join(names,sql`,`)}) VALUES (${sql.join(entries.map(([,v])=>sql`${v}`),sql`,`)}) RETURNING id,version`);
      return result;
    },
    async get(id: string) {
      const [record] = await tx.select(projection).from(records).where(and(eq(records.id,id),eq(records.isTest,false),activeSpesRecord(records.id))).limit(1);
      return record ?? null;
    },
    async update(id: string, version: number, values: Partial<typeof records.$inferInsert>) {
      const [result] = await tx.update(records).set(values).where(and(eq(records.id, id), eq(records.version, version)))
        .returning({ id: records.id, version: records.version });
      return result ?? null;
    },
    async list(input: z.infer<typeof listSchema>) {
      const pattern = `%${input.search.replace(/[\\%_]/g, "\\$&")}%`;
      const where=and(eq(records.isTest,false),activeSpesRecord(records.id),input.directory?eq(records.directory,input.directory):undefined,input.year?eq(records.programYear,input.year):undefined,
        input.applicationStatus==="unrecorded"?isNull(records.applicationStatus):input.applicationStatus?eq(records.applicationStatus,input.applicationStatus):undefined,
        input.search?or(...Object.values(spesReadProjection).map(column=>ilike(sql`${column}::text`,pattern))):undefined);
      const sorts = { createdAt: records.createdAt, studentName: records.studentName, school: records.school,
        assignedEmployer: records.assignedEmployer, allowance: records.allowance, applicationStatus: records.applicationStatus,programYear:records.programYear };
      const order = input.direction === "asc" ? asc : desc;
      const rows = await tx.select(projection).from(records).where(where).orderBy(order(sorts[input.sort]), asc(records.id))
        .limit(input.pageSize).offset((input.page - 1) * input.pageSize);
      const [count] = await tx.select({ total: sql<number>`count(*)::integer` }).from(records).where(where);
      return { rows, total: count.total, page: input.page, pageSize: input.pageSize };
    },
  };
}

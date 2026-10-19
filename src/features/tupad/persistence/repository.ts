import "server-only";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Database } from "@/db/connection";
import { tupadParticipations as records } from "./schema";
import type { listSchema } from "./validation";

export type TupadTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
const summary = {
  id: records.id, tupadId: records.tupadId, fullName: records.fullName, barangay: records.barangay,
  municipality: records.municipality, batchPeriod: records.batchPeriod, status: records.status, version: records.version,
};
const detail = {
  ...summary, origin: records.origin, firstName: records.firstName, middleName: records.middleName,
  lastName: records.lastName, extensionName: records.extensionName, sex: records.sex, birthdate: records.birthdate,
  contact: records.contact, street: records.street, province: records.province, daysWorked: records.daysWorked,
  dailyWage: records.dailyWage, totalAmount: records.totalAmount, sourceFile: records.sourceFile, sourceSheet: records.sourceSheet,
};

/** Internal SQL adapter ONLY. The service owns verified identity, RBAC, program
 * scope, transaction, audit and error handling. Never expose this as a route.
 */
export function createTupadRepository(tx: TupadTransaction) {
  return {
    async insert(values: typeof records.$inferInsert) {
      const [result] = await tx.insert(records).values(values).returning({id:records.id,version:records.version});
      return result;
    },
    async get(id: string) {
      const [record] = await tx.select(detail).from(records).where(eq(records.id,id)).limit(1);
      return record ?? null;
    },
    async update(id: string, version: number, values: Partial<typeof records.$inferInsert>) {
      const [result] = await tx.update(records).set(values)
        .where(and(eq(records.id,id),eq(records.version,version),eq(records.origin,"MANUAL")))
        .returning({id:records.id,version:records.version});
      return result ?? null;
    },
    async list(input: z.infer<typeof listSchema>) {
      // Escape wildcard syntax too: input is a literal search term, not SQL or a
      // user-controlled LIKE pattern. Summary fields only; no PII field expansion.
      const pattern = `%${input.search.replace(/[\\%_]/g,"\\$&")}%`;
      const where = and(input.status ? eq(records.status,input.status) : undefined,
        input.search ? or(...[records.tupadId,records.fullName,records.barangay,records.municipality,records.batchPeriod].map(column=>ilike(column,pattern))) : undefined);
      const sorts = {createdAt:records.createdAt,tupadId:records.tupadId,fullName:records.fullName,status:records.status};
      const direction = input.direction === "asc" ? asc : desc;
      const rows = await tx.select(summary).from(records).where(where)
        .orderBy(direction(sorts[input.sort]),asc(records.id)).limit(input.pageSize).offset((input.page-1)*input.pageSize);
      const [count] = await tx.select({total:sql<number>`count(*)::integer`}).from(records).where(where);
      return {rows,total:count.total,page:input.page,pageSize:input.pageSize};
    },
  };
}

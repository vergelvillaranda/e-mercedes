import "server-only";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Database } from "@/db/connection";
import { spesApplications as records } from "./schema";
import type { listSchema } from "./validation";

export type SpesTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
// Explicit five-field DTO; no actor IDs, submission UUIDs or arbitrary columns.
const projection = { id: records.id, studentName: records.studentName, school: records.school,
  assignedEmployer: records.assignedEmployer, allowance: records.allowance,
  applicationStatus: records.applicationStatus, version: records.version };

/** Internal parameterized SQL adapter; the service owns all authorization. */
export function createSpesRepository(tx: SpesTransaction) {
  return {
    async insert(values: typeof records.$inferInsert) {
      const [result] = await tx.insert(records).values(values).returning({ id: records.id, version: records.version });
      return result;
    },
    async get(id: string) {
      const [record] = await tx.select(projection).from(records).where(eq(records.id, id)).limit(1);
      return record ?? null;
    },
    async update(id: string, version: number, values: Partial<typeof records.$inferInsert>) {
      const [result] = await tx.update(records).set(values).where(and(eq(records.id, id), eq(records.version, version)))
        .returning({ id: records.id, version: records.version });
      return result ?? null;
    },
    async list(input: z.infer<typeof listSchema>) {
      const pattern = `%${input.search.replace(/[\\%_]/g, "\\$&")}%`;
      const where = and(input.directory ? inArray(records.applicationStatus,input.directory === "Applicants" ? ["Applied","Endorsed"] : ["Deployed","Completed"]) : undefined,
        input.applicationStatus ? eq(records.applicationStatus, input.applicationStatus) : undefined,
        input.search ? or(ilike(records.studentName, pattern), ilike(records.school, pattern), ilike(records.assignedEmployer, pattern),
          ilike(sql`${records.allowance}::text`, pattern), ilike(sql`${records.applicationStatus}::text`, pattern)) : undefined);
      const sorts = { createdAt: records.createdAt, studentName: records.studentName, school: records.school,
        assignedEmployer: records.assignedEmployer, allowance: records.allowance, applicationStatus: records.applicationStatus };
      const order = input.direction === "asc" ? asc : desc;
      const rows = await tx.select(projection).from(records).where(where).orderBy(order(sorts[input.sort]), asc(records.id))
        .limit(input.pageSize).offset((input.page - 1) * input.pageSize);
      const [count] = await tx.select({ total: sql<number>`count(*)::integer` }).from(records).where(where);
      return { rows, total: count.total, page: input.page, pageSize: input.pageSize };
    },
  };
}

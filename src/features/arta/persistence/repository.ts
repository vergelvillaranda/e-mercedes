import "server-only";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Database } from "@/db/connection";
import { artaRecords as records } from "./schema";
import type { listSchema } from "./validation";

export type ArtaTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
// Explicit five-field DTO; no actor IDs, submission UUIDs or arbitrary columns.
const projection = { id: records.id, serviceTransaction: records.serviceTransaction, targetProcessingDays: sql<string | null>`${records.targetProcessingDays}::text`,
  reportingMonth: records.reportingMonth, actualDays: sql<string | null>`${records.actualDays}::text`,
  status: records.status, version: records.version };

/** Internal parameterized SQL adapter; the service owns all authorization. */
export function createArtaRepository(tx: ArtaTransaction) {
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
      const where = and(input.status ? eq(records.status, input.status) : undefined,
        input.search ? or(ilike(records.serviceTransaction, pattern), ilike(sql`${records.targetProcessingDays}::text`, pattern), ilike(sql`${records.reportingMonth}::text`, pattern),
          ilike(sql`${records.actualDays}::text`, pattern), ilike(sql`${records.status}::text`, pattern)) : undefined);
      const sorts = { createdAt: records.createdAt, serviceTransaction: records.serviceTransaction, targetProcessingDays: records.targetProcessingDays,
        reportingMonth: records.reportingMonth, actualDays: records.actualDays, status: records.status };
      const order = input.direction === "asc" ? asc : desc;
      const rows = await tx.select(projection).from(records).where(where).orderBy(order(sorts[input.sort]), asc(records.id))
        .limit(input.pageSize).offset((input.page - 1) * input.pageSize);
      const [count] = await tx.select({ total: sql<number>`count(*)::integer` }).from(records).where(where);
      return { rows, total: count.total, page: input.page, pageSize: input.pageSize };
    },
  };
}

import "server-only";
import { and, asc, desc, eq, ilike, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Database } from "@/db/connection";
import { cdspActivities as records } from "./schema";
import type { listSchema } from "./validation";

export type CdspTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
const projection = {
  id: records.id,
  recordNumber: records.recordNumber,
  activityDate: records.activityDate,
  school: records.school,
  participants: records.participants,
  version: records.version,
};
const trashProjection = {
  ...projection,
  deletedAt: sql<string>`${records.deletedAt}::text`.as("deletedAt"),
};

/** Internal parameterized SQL adapter; the service owns all authorization. */
export function createCdspRepository(tx: CdspTransaction) {
  const searchWhere = (search: string) => {
    if (!search) return undefined;
    const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    return or(
      ilike(records.school, pattern),
      ilike(records.participants, pattern),
      ilike(sql`${records.activityDate}::text`, pattern),
      ilike(sql`${records.recordNumber}::text`, pattern),
    );
  };
  return {
    async nextRecordNumber() {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('app.cdsp_activities.record_number', 0))`);
      const [row] = await tx.select({ maximum: sql<number>`COALESCE(MAX(${records.recordNumber}), 0)::integer` }).from(records);
      return row.maximum + 1;
    },
    async insert(values: typeof records.$inferInsert) {
      const [result] = await tx.insert(records).values(values).returning({ id: records.id, version: records.version });
      return result;
    },
    async get(id: string) {
      const [record] = await tx.select(projection).from(records)
        .where(and(eq(records.id, id), isNull(records.deletedAt))).limit(1);
      return record ?? null;
    },
    async update(id: string, version: number, values: Partial<typeof records.$inferInsert>) {
      const [result] = await tx.update(records).set(values)
        .where(and(eq(records.id, id), eq(records.version, version), isNull(records.deletedAt)))
        .returning({ id: records.id, version: records.version });
      return result ?? null;
    },
    async archive(id: string, version: number, actor: string) {
      const [result] = await tx.update(records).set({ deletedAt: new Date(), deletedBy: actor, updatedBy: actor })
        .where(and(eq(records.id, id), eq(records.version, version), isNull(records.deletedAt)))
        .returning({ id: records.id, version: records.version });
      return result ?? null;
    },
    async restore(id: string, version: number, actor: string) {
      const [result] = await tx.update(records).set({ deletedAt: null, deletedBy: null, updatedBy: actor })
        .where(and(eq(records.id, id), eq(records.version, version), isNotNull(records.deletedAt)))
        .returning({ id: records.id, version: records.version });
      return result ?? null;
    },
    async list(input: z.infer<typeof listSchema>) {
      const where = and(isNull(records.deletedAt), searchWhere(input.search));
      const rows = await tx.select(projection).from(records).where(where)
        .orderBy(asc(records.recordNumber), asc(records.id))
        .limit(input.pageSize).offset((input.page - 1) * input.pageSize);
      const [count] = await tx.select({ total: sql<number>`count(*)::integer` }).from(records).where(where);
      return { rows, total: count.total, page: input.page, pageSize: input.pageSize };
    },
    async listTrash(page = 1, pageSize = 50) {
      const where = isNotNull(records.deletedAt);
      const rows = await tx.select(trashProjection).from(records).where(where)
        .orderBy(desc(records.deletedAt), asc(records.recordNumber), asc(records.id))
        .limit(pageSize).offset((page - 1) * pageSize);
      const [count] = await tx.select({ total: sql<number>`count(*)::integer` }).from(records).where(where);
      return { rows, total: count.total, page, pageSize };
    },
    async exportRows(search: string) {
      const where = and(isNull(records.deletedAt), searchWhere(search));
      const rows = await tx.select(projection).from(records).where(where)
        .orderBy(asc(records.recordNumber), asc(records.id)).limit(20001);
      if (rows.length > 20000) throw new Error("EXPORT_LIMIT");
      return rows;
    },
  };
}

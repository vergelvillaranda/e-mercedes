import "server-only";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Database } from "@/db/connection";
import { jobReferrals as records } from "./schema";
import type { listSchema } from "./validation";

export type JobReferralTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
// Referral-only DTO; never exposes the linked UUID or joins Job Seekers data.
const projection = { id: records.id, applicantName: records.applicantName, employer: records.employer,
  dateIssued: records.dateIssued, position: records.position,
  status: records.status, version: records.version };

/** Internal parameterized SQL adapter; the service owns all authorization. */
export function createJobReferralRepository(tx: JobReferralTransaction) {
  return {
    async insert(values: typeof records.$inferInsert) {
      const [result] = await tx.insert(records).values(values).returning({ id: records.id, version: records.version });
      return result;
    },
    async get(id: string) {
      const [record] = await tx.select(projection).from(records).where(eq(records.id, id)).limit(1);
      return record ?? null;
    },
    // Internal mutation precondition only; never returned by get/list/actions.
    async getLink(id: string) {
      const [record] = await tx.select({ jobSeekerId: records.jobSeekerId }).from(records).where(eq(records.id, id)).limit(1);
      return record;
    },
    async update(id: string, version: number, values: Partial<typeof records.$inferInsert>) {
      const [result] = await tx.update(records).set(values).where(and(eq(records.id, id), eq(records.version, version)))
        .returning({ id: records.id, version: records.version });
      return result ?? null;
    },
    async list(input: z.infer<typeof listSchema>) {
      const pattern = `%${input.search.replace(/[\\%_]/g, "\\$&")}%`;
      const where = and(input.status ? eq(records.status, input.status) : undefined,
        input.search ? or(ilike(records.applicantName, pattern), ilike(records.employer, pattern), ilike(sql`${records.dateIssued}::text`, pattern),
          ilike(sql`${records.position}::text`, pattern), ilike(sql`${records.status}::text`, pattern)) : undefined);
      const sorts = { createdAt: records.createdAt, applicantName: records.applicantName, employer: records.employer,
        dateIssued: records.dateIssued, position: records.position, status: records.status };
      const order = input.direction === "asc" ? asc : desc;
      const rows = await tx.select(projection).from(records).where(where).orderBy(order(sorts[input.sort]), asc(records.id))
        .limit(input.pageSize).offset((input.page - 1) * input.pageSize);
      const [count] = await tx.select({ total: sql<number>`count(*)::integer` }).from(records).where(where);
      return { rows, total: count.total, page: input.page, pageSize: input.pageSize };
    },
  };
}

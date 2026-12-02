import "server-only";
import { applicationTable } from "@/db/namespace-sql";
import { activeTupadRecord } from "./active-record.server";
import { cache } from "react";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import { readDatabaseEnvironment } from "@/db/environment";
import * as foundation from "@/db/schema";
import { assertProgramAccess } from "@/lib/auth/policy";
import { requireActiveProfile } from "@/lib/auth/server";
import { createTupadReadRepository, getTupadDetailAccess } from "./read-repository";
import { tupadListQuery, tupadDetailQuery } from "./read-model";
import { TupadPersistenceError } from "../persistence/errors";
import type { TupadTransaction } from "../persistence/repository";
import type { ManagedRecord, TupadCategory } from "./model";
import { getTupadRuntimeDatabase } from "./runtime.server";

let reader: ReturnType<typeof drizzle<typeof foundation>> | undefined;
async function getTupadReadDatabase() {
  const context = await requireActiveProfile();
  assertProgramAccess(context, "TUPAD", "tupad.view");
  let database;
  if (process.env.TUPAD_DATABASE_URL) database = await getTupadRuntimeDatabase();
  else {
    if (!reader) {
      const config = readDatabaseEnvironment({ DATABASE_URL: process.env.TUPAD_READ_DATABASE_URL, DATABASE_SSL_CA: process.env.DATABASE_SSL_CA, NODE_ENV: process.env.NODE_ENV });
      const client = postgres(config.connectionUrl, { ssl: config.ssl, prepare: false, fetch_types: false, max: 2, connect_timeout: 10, idle_timeout: 20, onnotice() {} });
      reader = drizzle(client, { schema: foundation, logger: false });
    }
    database = reader;
  }
  return database;
}

export async function withTupadRead<T>(run: (tx: TupadTransaction) => Promise<T>): Promise<T> {
  return (await getTupadReadDatabase()).transaction(run, { accessMode: "read only", isolationLevel: "repeatable read" });
}

export { managedRecordFromHostedRow } from "./hosted-model";
import { managedRecordFromHostedRow } from "./hosted-model";

export async function loadHostedTupadRecords(directory: TupadCategory) {
  return withTupadRead(async tx => (await createTupadReadRepository(tx).listAll(directory)).map(managedRecordFromHostedRow));
}

export async function loadTupadDirectory(input: unknown) {
  const query = tupadListQuery.parse(input);
  return withTupadRead(async tx => {
    const page = await createTupadReadRepository(tx).list(query);
    const batches = await tx.execute<{ id: string; year: number; label: string }>(sql`SELECT id,year,label FROM ${applicationTable("tupad_batches")} ORDER BY year DESC,label,id`);
    const [summary] = await tx.execute<{ records: number; batches: number; years: number; review: number }>(sql`
      SELECT count(*)::int AS records,count(DISTINCT batch_id)::int AS batches,count(DISTINCT year)::int AS years,
        count(*) FILTER (WHERE validation_disposition='warning')::int AS review FROM ${applicationTable("tupad_records")}
      WHERE ${activeTupadRecord(sql`id`)} AND CASE WHEN ${query.directory}='Beneficiaries' THEN category='Beneficiaries' OR application_decision='Approved'
        ELSE category='Applicants' AND application_decision IS DISTINCT FROM 'Approved' END`);
    return { records: page.rows.map(managedRecordFromHostedRow), total: page.total, query, batches: Array.from(batches), summary };
  });
}
export type TupadDirectoryPage = Awaited<ReturnType<typeof loadTupadDirectory>>;

export async function exportTupadDirectory(input: unknown, signal?: AbortSignal) {
  const query = tupadListQuery.parse(input);
  return withTupadRead(async tx => {
    const repository = createTupadReadRepository(tx);
    const records: ManagedRecord[] = [];
    for (let page = 1; ; page++) {
      if (signal?.aborted) throw new Error("EXPORT_CANCELLED");
      const result = await repository.list({ ...query, page, pageSize: 50 });
      if (result.total > 20_000) throw new Error("EXPORT_LIMIT");
      records.push(...result.rows.map(managedRecordFromHostedRow));
      if (result.rows.length < 50) return records;
    }
  });
}

export async function loadTupadDetail(input: unknown) {
  const query = tupadDetailQuery.parse(input);
  return withTupadRead(async tx => {
    const rights = await getTupadDetailAccess(tx);
    const row = await createTupadReadRepository(tx).get(query.id, query.directory, rights.history, {actor:rights.history,dependent:rights.dependent,issues:true});
    if (!row) throw new TupadPersistenceError("not_found");
    return managedRecordFromHostedRow(row);
  });
}

// Request-scoped, never shared between users or persisted across requests.
export const loadTupadCounts = cache(async () => withTupadRead(async tx => {
  const rows = await tx.execute<{ category: string; decision: string | null; workflow: string | null; year: number; count: number }>(sql`
    SELECT CASE WHEN application_decision='Approved' THEN 'Beneficiaries' ELSE category END AS category,
      application_decision AS decision,workflow_status AS workflow,year,count(*)::int AS count
    FROM ${applicationTable("tupad_records")} r WHERE ${activeTupadRecord()} GROUP BY 1,2,3,4 ORDER BY 1,4,2,3`);
  return Array.from(rows);
}));

export async function loadDeletedTupadApplicants(page = 1): Promise<import("./lifecycle").ApplicantTrashPage | undefined> {
  const { tupadLifecycleEnabled, canManageTupadTrash } = await import("./lifecycle");
  if (!tupadLifecycleEnabled()) return;
  const context = await requireActiveProfile();
  if (!canManageTupadTrash(context, "archive") && !canManageTupadTrash(context, "restore")) return;
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) page = 1;
  return withTupadRead(async tx => {
    const restorable = context.role.key === "SUPER_ADMIN" ? sql`true` : sql`r.application_decision IS DISTINCT FROM 'Approved'`;
    const [total] = await tx.execute<{ total: number }>(sql`
      SELECT count(*)::int AS total FROM ${applicationTable("tupad_applicant_trash")} t
      JOIN ${applicationTable("tupad_records")} r ON r.id=t.record_id
      WHERE t.restored_at IS NULL AND ${restorable}`);
    const rows = await tx.execute<{ id: string; name: string; version: number; deletedAt: string; expiresAt: string; deletedBy: string }>(sql`
      SELECT r.id,concat_ws(' ',p.first_name,p.middle_name,p.last_name,p.extension_name) AS name,r.version,
       t.deleted_at::text AS "deletedAt",t.expires_at::text AS "expiresAt",actor.full_name AS "deletedBy"
      FROM ${applicationTable("tupad_applicant_trash")} t JOIN ${applicationTable("tupad_records")} r ON r.id=t.record_id JOIN ${applicationTable("tupad_people")} p ON p.id=r.person_id
      JOIN ${applicationTable("profiles")} actor ON actor.id=t.deleted_by WHERE t.restored_at IS NULL AND ${restorable} ORDER BY t.deleted_at DESC,r.id LIMIT 20 OFFSET ${(page - 1) * 20}`);
    return { rows: Array.from(rows).map(row=>({...row,deletedAt:new Date(row.deletedAt).toISOString(),expiresAt:new Date(row.expiresAt).toISOString()})), total: total.total, page, pageSize: 20, reference: new Date().toISOString() };
  });
}

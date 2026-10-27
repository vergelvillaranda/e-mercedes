/** Operator-only real-source TUPAD import. Never import into a route/Server Action. */
import "server-only";
import { spawnSync } from "node:child_process";
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import { z } from "zod";
import * as foundation from "../src/db/schema";
import { OPERATION1_TARGET } from "./lib/tupad-operation1";
import { operation1Configuration } from "./lib/tupad-operation1-authorization";
import { loadDatabaseEnvironment } from "./db-cli";
import { preparePrivateTupadMigration, type PrivateTupadPlan } from "../src/features/tupad/management/private-migration";
import { privateDigest, privateIssueDigest, privateSourceKey } from "../src/features/tupad/management/private-import-review";
import { TUPAD_SOURCE_BATCHES } from "../src/features/tupad/management/model";
import { tupadBatches, tupadImportRuns, tupadPeople, tupadRecords } from "../src/features/tupad/management/schema";

class ImportStop extends Error { constructor(public readonly code: string) { super(code); } }
const stop = (code: string): never => { throw new ImportStop(code); };

const EXPECTED = { records: 4483, beneficiaries: 4439, applicants: 44, didntWork: 44, warnings: 371, people: 4483, ledger: 4483, reviews: 371 };
const REVIEW_REASON = "Bulk approved by the project owner at import; warning text is kept on the record.";

const authorizationSchema = z.object({
  operation: z.literal("TUPAD_REAL_SOURCE_IMPORT"), executionAuthorized: z.literal(true),
  authorizationId: z.uuid(), projectRef: z.literal(OPERATION1_TARGET.projectRef),
  database: z.literal("postgres"), schema: z.literal("app"),
  databaseSystemIdentifier: z.string().regex(/^[1-9][0-9]{15,19}$/),
  sourceManifestDigest: z.string().regex(/^[a-f0-9]{64}$/),
  actorProfileId: z.uuid(),
  encryptedBackupFile: z.string().startsWith("/"), encryptedBackupSha256: z.string().regex(/^[a-f0-9]{64}$/),
  windowStartsAt: z.iso.datetime({ offset: true }), windowEndsAt: z.iso.datetime({ offset: true }),
  ownerAuthorizesHostedPersonalData: z.literal(true), accessRuleDocumented: z.literal(true),
}).strict();
type Authorization = z.infer<typeof authorizationSchema>;

function privateFile(filename: string, maxBytes: number) {
  const fd = openSync(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.uid !== process.getuid?.() || (stat.mode & 0o777) !== 0o600 || stat.nlink !== 1 || stat.size > maxBytes) stop("PRIVATE_FILE_REQUIRED");
    return readFileSync(fd);
  } finally { closeSync(fd); }
}

function readAuthorization(filename: string, root: string, planDigest: string, now = Date.now()): Authorization {
  let value: unknown;
  try {
    const resolved = realpathSync(filename), dir = lstatSync(path.dirname(resolved));
    if (resolved !== filename || resolved.startsWith(realpathSync(root) + "/") || !dir.isDirectory() || dir.uid !== process.getuid?.() || (dir.mode & 0o777) !== 0o700) stop("PRIVATE_OPERATOR_DIRECTORY_REQUIRED");
    value = JSON.parse(privateFile(filename, 65536).toString("utf8"));
  } catch (error) { if (error instanceof ImportStop) throw error; return stop("AUTHORIZATION_FILE_REFUSED"); }
  const parsed = authorizationSchema.safeParse(value);
  if (!parsed.success) return stop("EXPLICIT_AUTHORIZATION_REQUIRED");
  const a = parsed.data, start = Date.parse(a.windowStartsAt), end = Date.parse(a.windowEndsAt);
  if (a.sourceManifestDigest !== planDigest) stop("SOURCE_DIGEST_MISMATCH");
  if (end <= start || end - start > 60 * 60_000 || now < start || now + 120_000 >= end) stop("WINDOW_REQUIRED");
  try {
    const backup = privateFile(a.encryptedBackupFile, 512 * 1024 * 1024);
    if (createHash("sha256").update(backup).digest("hex") !== a.encryptedBackupSha256) throw new Error();
    if (lstatSync(a.encryptedBackupFile).mtimeMs < now - 3 * 3600_000) stop("BACKUP_NOT_FRESH");
  } catch (error) { if (error instanceof ImportStop) throw error; stop("BACKUP_ARTIFACT_REFUSED"); }
  return a;
}

function claim(file: string, a: Authorization) {
  const marker = path.join(path.dirname(file), ".tupad-import-" + a.authorizationId + ".attempt.jsonl");
  let fd: number;
  try { fd = openSync(marker, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600); }
  catch { return stop("AUTHORIZATION_ALREADY_USED_OR_UNAVAILABLE"); }
  const record = (state: string) => {
    writeFileSync(fd, JSON.stringify({ operation: a.operation, authorizationId: a.authorizationId, state, recordedAt: new Date().toISOString() }) + "\n");
    fsyncSync(fd);
  };
  record("started_reconciliation_required_until_final_result");
  return { record, close: () => closeSync(fd) };
}

function buildPlan(): PrivateTupadPlan {
  const env: NodeJS.ProcessEnv = { NODE_ENV: "test" };
  for (const key of ["PATH", "HOME", "LANG"]) if (process.env[key]) env[key] = process.env[key];
  const read = spawnSync("python3", ["scripts/lib/tupad_read_workbooks.py", "--private-pipe-only"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout: 30000, env });
  if (read.error || read.status !== 0) stop("PRIVATE_SOURCE_READER");
  return preparePrivateTupadMigration(JSON.parse(read.stdout), "operator-original");
}

/** Counts only: finds values the database CHECK constraints would reject, before any write. */
function preflight(plan: PrivateTupadPlan) {
  const bad: Record<string, number> = {};
  const flag = (key: string) => { bad[key] = (bad[key] ?? 0) + 1; };
  for (const row of plan.rows) {
    const f = row.fields;
    if (f.birthdate !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(f.birthdate) || Number.isNaN(Date.parse(f.birthdate)))) flag("birthdate");
    if (f.daysWorked !== null && !(Number.isInteger(Number(f.daysWorked)) && Number(f.daysWorked) >= 0 && Number(f.daysWorked) <= 999999)) flag("daysWorked");
    for (const key of ["dailyWage", "totalAmount"] as const) {
      const v = f[key];
      if (v !== null && !/^\d{1,12}(\.\d{1,2})?$/.test(v)) flag(key);
    }
  }
  return bad;
}

const kindOf = (p: string) => p === "Didn't Work" ? "DIDNT_WORK" as const : p === "Historical registry" ? "HISTORICAL_REGISTRY" as const : "PAYROLL_WORKSHEET" as const;
function* chunks<T>(items: T[], size = 400) { for (let i = 0; i < items.length; i += size) yield items.slice(i, i + size); }

async function importRows(client: postgres.Sql, plan: PrivateTupadPlan, a: Authorization) {
  const db = drizzle(client, { schema: foundation, logger: false });
  const actorId = a.actorProfileId;
  return db.transaction(async tx => {
    await tx.execute(sql`SET LOCAL lock_timeout='3s'`);
    await tx.execute(sql`SET LOCAL statement_timeout='120s'`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('epeso:tupad-real-import',0))`);
    const [identity] = await tx.execute<{ db: string; usr: string; sysid: string }>(sql`SELECT current_database() AS db, current_user AS usr, (SELECT system_identifier::text FROM pg_control_system()) AS sysid`);
    if (!identity || identity.db !== "postgres" || identity.usr !== "postgres" || identity.sysid !== a.databaseSystemIdentifier) throw new ImportStop("TARGET_REFUSED");
    const [actor] = await tx.execute<{ id: string }>(sql`SELECT p.id FROM app.profiles p JOIN app.roles r ON r.id = p.role_id WHERE p.id = ${actorId} AND r.key = 'SUPER_ADMIN'`);
    if (!actor) throw new ImportStop("ACTOR_REFUSED");
    const batches = await tx.select().from(tupadBatches);
    if (batches.length !== 4 || TUPAD_SOURCE_BATCHES.some(e => !batches.some(b => b.id === e.id && b.year === e.year && b.label === e.label && b.sourceFile === e.file && b.officialBatchNumber === null))) throw new ImportStop("BATCHES_REFUSED");
    const [existing] = await tx.execute<{ n: number }>(sql`SELECT ((SELECT count(*) FROM app.tupad_records) + (SELECT count(*) FROM app.tupad_people) + (SELECT count(*) FROM app.tupad_import_runs) + (SELECT count(*) FROM app.tupad_private_import_executions))::int AS n`);
    if (!existing || existing.n !== 0) throw new ImportStop("TARGET_NOT_EMPTY");

    const runId = randomUUID();
    const items = plan.rows.map(row => {
      const batch = TUPAD_SOURCE_BATCHES.find(b => b.file === row.sourceFile && b.year === row.year);
      if (!batch) throw new ImportStop("BATCH_REFUSED");
      return { row, batch, personId: randomUUID(), recordId: randomUUID(), reviewId: row.validation === "warning" ? randomUUID() : null };
    });
    const selectionDigest = privateDigest(items.map(i => [privateSourceKey(i.row), "imported", i.reviewId]));
    await tx.insert(tupadImportRuns).values({ id: runId, manifestDigest: plan.digest, records: items.length, warnings: items.filter(i => i.reviewId).length, actorId });
    await tx.execute(sql`INSERT INTO app.tupad_private_import_executions (manifest_digest,run_id,request_id,selection_digest,source_records,imported,deferred,actor_id) VALUES (${plan.digest},${runId},${randomUUID()},${selectionDigest},${items.length},${items.length},0,${actorId})`);

    for (const part of chunks(items)) {
      await tx.insert(tupadPeople).values(part.map(({ row, personId }) => { const f = row.fields; return {
        id: personId, firstName: f.firstName, middleName: f.middleName, lastName: f.lastName, extensionName: f.extensionName, sex: f.sex, birthdate: f.birthdate,
        contact: f.contact, street: f.street, barangay: f.barangay, municipality: f.municipality, province: f.province, dependent: f.dependent, createdBy: actorId }; }));
    }
    for (const part of chunks(items)) {
      await tx.insert(tupadRecords).values(part.map(({ row, batch, personId, recordId }) => { const f = row.fields; return {
        id: recordId, personId, batchId: batch.id, year: row.year, category: row.category, participationKind: kindOf(row.participation),
        workflowStatus: null, applicationDecision: null, paymentStatus: null, registrationState: null,
        tupadId: f.tupadId, daysWorked: f.daysWorked === null ? null : Number(f.daysWorked), dailyWage: f.dailyWage, totalAmount: f.totalAmount,
        sourceFile: row.sourceFile, sourceSheet: row.sourceSheet, sourceRow: row.sourceRow, sourceArtifactSha256: plan.artifacts[row.sourceFile],
        importRunId: runId, validationDisposition: row.validation as "valid" | "warning", validationIssues: row.issues, createdBy: actorId, updatedBy: actorId }; }));
    }
    for (const part of chunks(items.filter(i => i.reviewId))) {
      const values = part.map(i => sql`(${i.reviewId},${plan.digest},${i.row.sourceFile},${plan.artifacts[i.row.sourceFile]},${i.row.sourceSheet},${i.row.sourceRow},${privateIssueDigest(i.row)},1,'approve',${actorId},${REVIEW_REASON})`);
      await tx.execute(sql`INSERT INTO app.tupad_import_review_events (request_id,manifest_digest,source_file,source_artifact_sha256,source_sheet,source_row,issue_digest,revision,disposition,reviewer_id,reason) VALUES ${sql.join(values, sql`, `)}`);
    }
    for (const part of chunks(items)) {
      const values = part.map(i => sql`(${plan.digest},${i.row.sourceFile},${plan.artifacts[i.row.sourceFile]},${i.row.sourceSheet},${i.row.sourceRow},'imported',${i.reviewId},${i.recordId})`);
      await tx.execute(sql`INSERT INTO app.tupad_private_import_rows (manifest_digest,source_file,source_artifact_sha256,source_sheet,source_row,disposition,review_request_id,record_id) VALUES ${sql.join(values, sql`, `)}`);
    }
    for (const part of chunks(items)) {
      await tx.insert(foundation.auditLogs).values(part.map(i => ({ actorKind: "USER" as const, actorUserId: actorId, action: "IMPORT" as const, entityType: "tupad_records", entityId: i.recordId, metadata: { source: "tupad_real_import", warning: i.row.validation === "warning", version: 1 } })));
    }

    const [tally] = await tx.execute<{ records: number; beneficiaries: number; applicants: number; didntWork: number; warnings: number; people: number; ledger: number; reviews: number }>(sql`SELECT
      (SELECT count(*) FROM app.tupad_records WHERE import_run_id=${runId})::int AS records,
      (SELECT count(*) FROM app.tupad_records WHERE import_run_id=${runId} AND category='Beneficiaries')::int AS beneficiaries,
      (SELECT count(*) FROM app.tupad_records WHERE import_run_id=${runId} AND category='Applicants')::int AS applicants,
      (SELECT count(*) FROM app.tupad_records WHERE import_run_id=${runId} AND category='Applicants' AND participation_kind='DIDNT_WORK')::int AS "didntWork",
      (SELECT count(*) FROM app.tupad_records WHERE import_run_id=${runId} AND validation_disposition='warning')::int AS warnings,
      (SELECT count(*) FROM app.tupad_people)::int AS people,
      (SELECT count(*) FROM app.tupad_private_import_rows WHERE manifest_digest=${plan.digest})::int AS ledger,
      (SELECT count(*) FROM app.tupad_import_review_events WHERE manifest_digest=${plan.digest})::int AS reviews`);
    if (!tally || Object.entries(EXPECTED).some(([k, v]) => tally[k as keyof typeof tally] !== v)) throw new ImportStop("RECONCILIATION_FAILED");
    return tally;
  }, { isolationLevel: "serializable" });
}

async function main() {
  const args = process.argv.slice(2);
  const plan = buildPlan(), bad = preflight(plan);
  if (!args.length || (args.length === 1 && args[0] === "--plan")) {
    console.info(JSON.stringify({ mode: "PLAN_ONLY_NO_DATABASE_ACCESS", sourceRecords: plan.rows.length,
      beneficiaries: plan.rows.filter(r => r.category === "Beneficiaries").length, applicants: plan.rows.filter(r => r.category === "Applicants").length,
      warnings: plan.warnings, formatProblems: bad, sourceManifestDigest: plan.digest, personalValuesDisclosed: false }, null, 2));
    return;
  }
  if (args.length !== 3 || args[0] !== "--execute" || args[1] !== "--authorization-file" || !path.isAbsolute(args[2])
    || process.env.TUPAD_REAL_IMPORT_EXECUTION !== "explicit-operator-authorization") stop("EXECUTION_DISABLED");
  if (Object.keys(bad).length) stop("SOURCE_FORMAT_REVIEW_REQUIRED");
  if (!process.stdin.isTTY || !process.stdout.isTTY) stop("INTERACTIVE_OPERATOR_REQUIRED");
  const file = args[2];
  const approval = readAuthorization(file, process.cwd(), plan.digest);
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const expected = "IMPORT REAL TUPAD SOURCE " + approval.projectRef + " " + approval.authorizationId;
    if (await terminal.question("Separate execution approval required. Type exactly: " + expected + "\n> ") !== expected) stop("OPERATOR_CONFIRMATION_REFUSED");
  } finally { terminal.close(); }
  const fresh = readAuthorization(file, process.cwd(), plan.digest);
  if (JSON.stringify(fresh) !== JSON.stringify(approval)) stop("AUTHORIZATION_CHANGED");
  const marker = claim(file, fresh);
  let client: postgres.Sql | undefined;
  try {
    loadDatabaseEnvironment();
    const { configuration } = operation1Configuration(process.env);
    const c = configuration.credentials;
    client = postgres({ host: c.host, port: c.port, database: c.database, username: c.user, password: c.password, ssl: configuration.ssl,
      prepare: false, max: 1, max_lifetime: null, idle_timeout: 0, connect_timeout: 10, fetch_types: false, debug: false, onnotice() {}, backoff: () => 0,
      connection: { application_name: "epeso-tupad-real-import" } });
    const tally = await importRows(client, plan, fresh);
    marker.record("committed_and_reconciled");
    console.info(JSON.stringify({ result: "IMPORTED", ...tally }));
  } catch (error) {
    try { marker.record(error instanceof ImportStop ? "stopped:" + error.code : "failed_or_uncertain_reconcile_read_only"); } catch { /* receipt only */ }
    throw error;
  } finally {
    if (client) await client.end({ timeout: 3 }).catch(() => { console.error("CONNECTION_CLOSE_UNCONFIRMED: reconcile read-only; no retry."); });
    marker.close();
  }
}
main().catch((error: unknown) => {
  // Codes only: database errors can quote the failing row, which is personal data.
  console.error(JSON.stringify({ result: "STOPPED", code: error instanceof ImportStop ? error.code : "IMPORT_UNAVAILABLE",
    instruction: "Nothing is retried. If unsure whether it committed, reconcile read-only; do not delete the attempt record." }));
  process.exitCode = 1;
});

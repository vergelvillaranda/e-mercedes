import "server-only";
import { constants, openSync, closeSync, fstatSync, readFileSync, writeFileSync, fsyncSync, lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { readDatabaseEnvironment } from "../../src/db/environment";
import { readSupabaseEnvironment } from "../../src/lib/supabase/environment";
import { OPERATION1_TARGET, operation1ManifestDigest } from "./tupad-operation1";

export class Operation1ApprovalError extends Error {
  constructor(public readonly code: string) { super('Operation 1 approval/configuration refused.'); }
}
const stop = (code: string): never => { throw new Operation1ApprovalError(code); };
export const operation1AuthorizationSchema = z.object({
  operation: z.literal('TUPAD_OPERATION_1_SCHEMA_ONLY'), executionAuthorized: z.literal(true),
  authorizationId: z.uuid(), projectRef: z.literal(OPERATION1_TARGET.projectRef),
  database: z.literal(OPERATION1_TARGET.database), schema: z.literal('app'), maintenanceRole: z.literal('postgres'),
  // Must come from separate approved read-only evidence, never derived from URL.
  databaseSystemIdentifier: z.string().regex(/^[1-9][0-9]{15,19}$/),
  migrationManifestSha256: z.string().regex(/^[a-f0-9]{64}$/),
  windowStartsAt: z.iso.datetime({ offset: true }), windowEndsAt: z.iso.datetime({ offset: true }),
  recoveryOperatorConfirmed: z.literal(true), independentPassphraseConfirmed: z.literal(true),
  sameDeviceRiskAccepted: z.literal(true), scopedRecoveryLimitationsAccepted: z.literal(true),
  metadataInsertsAndObjectRevocationsApproved: z.literal(true),
}).strict();
export type Operation1Authorization = z.infer<typeof operation1AuthorizationSchema>;

export function validateOperation1Authorization(value: unknown, now = Date.now()): Operation1Authorization {
  const parsed = operation1AuthorizationSchema.safeParse(value);
  if (!parsed.success) return stop('EXPLICIT_AUTHORIZATION_REQUIRED');
  const approval = parsed.data, start = Date.parse(approval.windowStartsAt), end = Date.parse(approval.windowEndsAt);
  if (approval.migrationManifestSha256 !== operation1ManifestDigest()) stop('AUTHORIZATION_HASH_MISMATCH');
  if (end <= start || end - start > 60 * 60_000 || now < start || now + 120_000 >= end) stop('MAINTENANCE_WINDOW_REQUIRED');
  return approval;
}

export function operation1Invocation(args: readonly string[], enabled?: string) {
  if (!args.length || (args.length === 1 && args[0] === '--plan')) return { mode: 'plan' as const };
  if (args.length !== 3 || args[0] !== '--execute' || args[1] !== '--authorization-file' || !path.isAbsolute(args[2])
    || enabled !== 'explicit-operator-authorization') stop('EXECUTION_DISABLED');
  return { mode: 'execute' as const, authorizationFile: args[2] };
}

export function operation1Configuration(environment: Record<string, string | undefined>) {
  try {
    const configuration = readDatabaseEnvironment(environment, 'administration'), auth = readSupabaseEnvironment(environment);
    const c = configuration.credentials;
    if (c.host !== OPERATION1_TARGET.host || c.port !== 5432 || c.database !== 'postgres' || c.user !== 'postgres.' + OPERATION1_TARGET.projectRef
      || configuration.ssl === false || configuration.ssl.rejectUnauthorized !== true || !configuration.ssl.ca
      || auth.url !== 'https://' + OPERATION1_TARGET.projectRef + '.supabase.co') throw new Error();
    return { configuration, auth };
  } catch { return stop('MAINTENANCE_CONFIGURATION_REFUSED'); }
}

function privateFile(filename: string, maxBytes = 65536) {
  const fd = openSync(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.uid !== process.getuid?.() || (stat.mode & 0o777) !== 0o600 || stat.nlink !== 1 || stat.size > maxBytes) stop('PRIVATE_FILE_REQUIRED');
    return readFileSync(fd);
  } finally { closeSync(fd); }
}
export function readOperation1Authorization(filename: string, root: string) {
  try {
    const resolved = realpathSync(filename), parent = path.dirname(resolved), stat = lstatSync(parent);
    if (resolved !== filename || resolved.startsWith(realpathSync(root) + '/') || !stat.isDirectory() || stat.isSymbolicLink()
      || stat.uid !== process.getuid?.() || (stat.mode & 0o777) !== 0o700) stop('PRIVATE_OPERATOR_DIRECTORY_REQUIRED');
    return validateOperation1Authorization(JSON.parse(privateFile(filename).toString('utf8')));
  } catch (error) { if (error instanceof Operation1ApprovalError) throw error; return stop('AUTHORIZATION_FILE_REFUSED'); }
}

/** Both artifacts remain read-only. This is not a new restore or full-service
 * recovery claim. No decryption or passphrase access occurs in this command. */
export function verifyOperation1RecoveryArtifacts() {
  const backups = [
    ['/home/vergelvillaranda/e-peso-mercedes-backups/Phase2A-2026-10-17-lJak45', '9b454e6d12b464310947656272b8116eedfcbf5be8a42c99c7e54ecc5e689357'],
    ['/home/vergelvillaranda/e-peso-mercedes-backups/Operation1-2026-10-21-E6xO352O', '3d49a891184a650c3ab87b75d90865e030f52a7aa4f0a8a2956c1e704c40d720'],
  ];
  try {
    for (const [directory, expected] of backups) {
      const stat = lstatSync(directory);
      if (realpathSync(directory) !== directory || !stat.isDirectory() || stat.uid !== process.getuid?.() || (stat.mode & 0o777) !== 0o700) throw new Error();
      const filename = directory + '/foundation-auth.backup.json.gpg';
      if (createHash('sha256').update(privateFile(filename, 256 * 1024 * 1024)).digest('hex') !== expected
        || privateFile(filename + '.sha256').toString().trim() !== expected + '  foundation-auth.backup.json.gpg') throw new Error();
      const procedure = JSON.parse(privateFile(directory + '/recovery-procedure.json').toString());
      const verification = JSON.parse(privateFile(directory + '/' + path.basename(procedure.verification)).toString());
      if (procedure.ciphertextSha256 !== expected || createHash('sha256').update(privateFile(directory + '/restore-verify.mts')).digest('hex') !== procedure.verifierSha256
        || verification.sha256 !== expected || verification.results?.length !== 2 || verification.results.some((v: {result: string}) => v.result !== 'passed')) throw new Error();
    }
  } catch { stop('RECOVERY_ARTIFACTS_REFUSED'); }
}

/** Durable one-use record is created before any network traffic. Even rollback
 * consumes this approval. An interrupted/unknown attempt requires reconciliation
 * and a separately approved new authorization, never deletion of this marker. */
export function claimOperation1Authorization(filename: string, approval: Operation1Authorization) {
  const marker = path.join(path.dirname(filename), '.operation1-' + approval.authorizationId + '.attempt.jsonl');
  let fd: number;
  try { fd = openSync(marker, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600); }
  catch { return stop('AUTHORIZATION_ALREADY_USED_OR_UNAVAILABLE'); }
  const record = (state: string) => {
    const data = JSON.stringify({ operation: approval.operation, authorizationId: approval.authorizationId,
      migrationManifestSha256: approval.migrationManifestSha256, state, recordedAt: new Date().toISOString(), automaticRetryPermitted: false }) + '\n';
    // Append-only local receipt; don't erase the started marker during updates.
    writeFileSync(fd, data); fsyncSync(fd);
  };
  try {
    record('started_reconciliation_required_until_final_result');
    const parent = openSync(path.dirname(filename), constants.O_RDONLY | constants.O_DIRECTORY);
    try { fsyncSync(parent); } finally { closeSync(parent); }
  } catch { closeSync(fd); return stop('ATTEMPT_RECORD_UNAVAILABLE'); }
  return { record, close: () => closeSync(fd) };
}

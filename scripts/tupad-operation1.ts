/** Default invocation prints a plan ONLY: no env loading or network calls.
 * Hosted execution requires separately approved operator file, explicit enable
 * flag, unconsumed approval, active window and interactive typed confirmation. */
import "server-only";
import { get } from "node:https";
import { createInterface } from "node:readline/promises";
import postgres from "postgres";
import { loadDatabaseEnvironment } from "./db-cli";
import { privateImportMigrationArtifacts } from "../src/features/tupad/management/private-import-gate";
import { OPERATION1_TARGET, executeOperation1, reserveOperation1, operation1ManifestDigest, Operation1Error } from "./lib/tupad-operation1";
import { operation1Invocation, operation1Configuration, readOperation1Authorization, claimOperation1Authorization,
  verifyOperation1RecoveryArtifacts, validateOperation1Authorization, Operation1ApprovalError } from "./lib/tupad-operation1-authorization";

async function verifyProviderIdentity(url: string, key: string) {
  await new Promise<void>((resolve, reject) => {
    const req = get(url + '/auth/v1/health', { headers: { apikey: key }, rejectUnauthorized: true, timeout: 10000 }, response => {
      const valid = response.statusCode === 200 && response.headers['sb-project-ref'] === OPERATION1_TARGET.projectRef && response.socket instanceof Object
        && 'authorized' in response.socket && response.socket.authorized === true;
      let size = 0;
      response.on('data', chunk => { size += chunk.length; if (size > 65536) req.destroy(); });
      response.on('end', () => valid ? resolve() : reject(new Operation1ApprovalError('PROVIDER_IDENTITY_REFUSED')));
      response.on('error', () => reject(new Operation1ApprovalError('PROVIDER_IDENTITY_REFUSED')));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => reject(new Operation1ApprovalError('PROVIDER_IDENTITY_REFUSED')));
  });
}

async function main() {
  const mode = operation1Invocation(process.argv.slice(2), process.env.TUPAD_OPERATION1_EXECUTION);
  const artifacts = privateImportMigrationArtifacts(process.cwd());
  if (mode.mode === 'plan') {
    console.info(JSON.stringify({ mode: 'PLAN_ONLY_EXECUTION_DISABLED', target: OPERATION1_TARGET,
      migrationManifestSha256: operation1ManifestDigest(), artifacts: artifacts.map(({file,hash}) => ({file,hash})),
      transaction: 'One pinned connection, all four candidates and ledger entries; no foundation replay',
      requiredAuthorization: { operation: 'TUPAD_OPERATION_1_SCHEMA_ONLY', executionAuthorized: false,
        authorizationId: 'operator-approved UUID', projectRef: OPERATION1_TARGET.projectRef, database: 'postgres', schema: 'app', maintenanceRole: 'postgres',
        databaseSystemIdentifier: 'independent read-only SQL evidence required',
        migrationManifestSha256: operation1ManifestDigest(), windowStartsAt: 'approved ISO8601 offset', windowEndsAt: 'approved ISO8601 offset; <=60 minutes',
        recoveryOperatorConfirmed: true, independentPassphraseConfirmed: true, sameDeviceRiskAccepted: true,
        scopedRecoveryLimitationsAccepted: true, metadataInsertsAndObjectRevocationsApproved: true },
      requires: 'Private 0700 operator directory outside repository; 0600 strict authorization JSON; explicit enable flag; operator TTY; verified local backup artifacts',
      effects: '12 tables, one enum, four functions, indexes/guards, four batch metadata rows, four ledger rows; new-object protective revocations only',
      forbidden: 'Runtime provisioning, global PUBLIC/TEMP changes, foundation replay, Auth changes, personal import, persistence activation' }, null, 2));
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Operation1ApprovalError('INTERACTIVE_OPERATOR_REQUIRED');
  const approval = readOperation1Authorization(mode.authorizationFile, process.cwd());
  verifyOperation1RecoveryArtifacts();
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const expected = 'ACTIVATE SCHEMA ONLY ' + OPERATION1_TARGET.projectRef + ' ' + approval.authorizationId;
    if (await terminal.question('Separate execution approval required. Type exactly: ' + expected + '\n> ') !== expected)
      throw new Operation1ApprovalError('OPERATOR_CONFIRMATION_REFUSED');
  } finally { terminal.close(); }
  // Re-read after the human prompt; do not permit a stale or modified approval.
  const fresh = readOperation1Authorization(mode.authorizationFile, process.cwd());
  if (JSON.stringify(fresh) !== JSON.stringify(approval)) throw new Operation1ApprovalError('AUTHORIZATION_CHANGED');
  const attempt = claimOperation1Authorization(mode.authorizationFile, fresh);
  let client: postgres.Sql | undefined;
  let release: (() => void) | undefined;
  let committed = false;
  try {
    loadDatabaseEnvironment();
    const { configuration, auth } = operation1Configuration(process.env);
    await verifyProviderIdentity(auth.url, auth.key); // Health only; never a sign-in.
    validateOperation1Authorization(fresh);
    const c = configuration.credentials;
    client = postgres({ host: c.host, port: c.port, database: c.database, username: c.user, password: c.password,
      ssl: configuration.ssl, prepare: false, max: 1, max_lifetime: null, idle_timeout: 0, connect_timeout: 10,
      fetch_types: false, debug: false, onnotice() {}, backoff: () => 0,
      connection: { application_name: 'epeso-operation1-schema-only', statement_timeout: 30000, lock_timeout: 3000 } });
    const reserved = await reserveOperation1(client); release = reserved.release;
    const result = await executeOperation1(reserved.wire, { kind: 'hosted', database: 'postgres', maintenanceRole: 'postgres',
      systemIdentifier: fresh.databaseSystemIdentifier, windowEndsAt: Date.parse(fresh.windowEndsAt) }, process.cwd());
    committed = true;
    attempt.record(result.state);
    console.info(JSON.stringify({ operation: 'TUPAD_OPERATION_1_SCHEMA_ONLY', ...result, nextOperationAuthorized: false }));
  } catch (error) {
    try { attempt.record(error instanceof Operation1Error ? error.code + ':' + error.state : committed ? 'committed_receipt_failed_reconcile_read_only' : 'stopped_before_schema_execution'); }
    catch { throw new Operation1Error(committed ? 'COMMITTED_VERIFICATION_FAILED' : 'ROLLBACK_UNCONFIRMED', committed ? 'committed' : 'unknown'); }
    if (committed) throw new Operation1Error('COMMITTED_VERIFICATION_FAILED', 'committed');
    throw error;
  } finally {
    // Never return a transaction-uncertain wire to another consumer. This client
    // is dedicated to this invocation; release only to shut down the entire pool.
    release?.();
    if (client) await client.end({ timeout: 3 }).catch(() => { console.error('OPERATION1_CONNECTION_CLOSE_UNCONFIRMED: read-only reconciliation required; no retry.'); });
    attempt.close();
  }
}
main().catch((error: unknown) => {
  console.error(JSON.stringify({ result: 'STOPPED', code: error instanceof Operation1Error || error instanceof Operation1ApprovalError ? error.code : 'OPERATION1_UNAVAILABLE',
    state: error instanceof Operation1Error ? error.state : 'not_started_or_receipt_required', automaticRetryPermitted: false,
    instruction: 'For an interrupted/unknown or committed-but-unverified attempt, perform read-only reconciliation. Do not rerun or delete the attempt record.' }));
  process.exitCode = 1;
});

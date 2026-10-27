/** Focused 22P02 reproduction and read-only grant regression. Fresh disposable
 * PostgreSQL only; no environment loader, hosted URLs or migration execution. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createT3Disposable } from "./disposable";
import { Operation1Error } from "../../scripts/lib/tupad-operation1";
import { verifyOperation1GrantPreflight } from "../../scripts/lib/tupad-operation1-grant-preflight";

const api = ['anon', 'authenticated', 'service_role', 'authenticator'];
// Same failing predicates/parameters as the removed temporary hosted helper:
// uncast ANY(JS-array) with catalog name columns, fetch_types:false.
const originalSql = `SELECT
 EXISTS(SELECT 1 FROM pg_namespace n CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
   WHERE n.nspname IN ('app','drizzle') AND a.grantee<>n.nspowner) AS schema_acl,
 EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname=ANY($1) AND
   (has_schema_privilege(r.oid,'app','USAGE,CREATE') OR has_schema_privilege(r.oid,'drizzle','USAGE,CREATE'))) AS api,
 EXISTS(SELECT 1 FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
   WHERE d.defaclrole=(SELECT oid FROM pg_roles WHERE rolname='postgres')
   AND (d.defaclnamespace=0 OR d.defaclnamespace='app'::regnamespace)
   AND a.grantee<>d.defaclrole AND a.grantee<>0
   AND a.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname=ANY($2))) AS defaults`;
const quote = (value: string) => { assert.match(value, /^[a-z][a-z0-9_]*$/); return '"' + value + '"'; };
let passed = 0, failed = 0;
async function scenario(name: string, run: () => Promise<void>) {
  try { await run(); passed++; console.info(JSON.stringify({ scenario: name, result: 'passed' })); }
  catch (error) { failed++; console.error(JSON.stringify({ scenario: name, result: 'failed',
    code: error instanceof Operation1Error ? error.code : 'SYNTHETIC_ASSERTION_FAILED' })); }
}
async function main() {
  if (process.argv.slice(2).join(' ') !== '--isolated-tupad-t3') throw Error('ISOLATION_REQUIRED');
  for (const key of Object.keys(process.env)) if (/DATABASE|SUPABASE|^PG/.test(key)) delete process.env[key];
  const fixture = await createT3Disposable(); let client: postgres.Sql | undefined;
  try {
    const database = 'op1_fixture_' + randomBytes(5).toString('hex');
    await fixture.bootstrap.unsafe('CREATE DATABASE ' + quote(database) + ' OWNER postgres');
    const sql = client = postgres({ host: fixture.socket, database, username: 'postgres', password: '', ssl: false,
      prepare: false, fetch_types: false, max: 1, connect_timeout: 3, debug: false, onnotice() {} });
    const [identity] = await sql`SELECT current_setting('cluster_name') AS marker,inet_server_addr() IS NULL AS local,current_database() AS database`;
    assert.equal(identity.marker, 'epeso_t3_disposable'); assert.equal(identity.local, true); assert.equal(identity.database, database);
    await sql.unsafe('CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)');
    // Foundation only in this new synthetic DB; no TUPAD candidates or executor.
    await migrate(drizzle(sql), { migrationsFolder: 'drizzle', migrationsSchema: 'drizzle', migrationsTable: '__drizzle_migrations' });
    const verify = () => verifyOperation1GrantPreflight(sql, 'postgres');
    const refused = () => assert.rejects(verify(), (error: unknown) => error instanceof Operation1Error && error.code === 'GRANTS_REFUSED');

    await scenario('reproduce exact ANY($1) conversion failure: inferred name[] OID 1003, malformed JS-array text, SQLSTATE 22P02', async () => {
      let firstOid = 0, secondOid = 0;
      await assert.rejects(sql.begin('READ ONLY', async tx => {
        await tx.unsafe('PREPARE original_grant_probe AS ' + originalSql);
        const [types] = await tx`SELECT parameter_types[1]::oid AS first_oid,parameter_types[2]::oid AS second_oid FROM pg_prepared_statements WHERE name='original_grant_probe'`;
        firstOid = Number(types.first_oid); secondOid = Number(types.second_oid);
        await tx.unsafe('DEALLOCATE original_grant_probe');
        await tx.unsafe(originalSql, [api, api]);
      }), (error: unknown) => {
        const e = error as { code?: string; message?: string; where?: string; parameters?: unknown[] };
        assert.equal(e.code, '22P02'); assert.match(e.message ?? '', /^malformed array literal:/);
        assert.match(e.where ?? '', /parameter \$1/); assert.equal(e.parameters?.[0], api.join(',')); return true;
      });
      assert.equal(firstOid, 1003); assert.equal(secondOid, 1003);
      console.info(JSON.stringify({ originalParameter: '$1 (also $2)', inferredType: 'pg_catalog.name[]', oid: firstOid,
        conversion: 'unregistered array serializer -> JS comma-joined string -> invalid PostgreSQL array literal', reproducedSqlstate: '22P02' }));
    });
    await scenario('corrected shared helper succeeds with fetch_types:false, explicit text[] parameter and READ ONLY transaction', async () => {
      assert.equal(sql.options.fetch_types, false);
      assert.deepEqual(await verify(), { status: 'verified', readOnly: true });
      const [rows] = await sql`SELECT (SELECT count(*)::int FROM app.profiles) AS profiles,(SELECT count(*)::int FROM pg_tables WHERE schemaname='app') AS tables`;
      assert.equal(rows.profiles, 0); assert.equal(rows.tables, 7);
    });
    await scenario('direct USAGE/CREATE for each API role is refused, not suppressed', async () => {
      for (const role of api) {
        await sql.unsafe('GRANT USAGE,CREATE ON SCHEMA app TO ' + quote(role));
        try { await refused(); } finally { await sql.unsafe('REVOKE ALL ON SCHEMA app FROM ' + quote(role)); }
      } await verify();
    });
    await scenario('PUBLIC schema access is detected as effective API access', async () => {
      await sql.unsafe('GRANT USAGE ON SCHEMA app TO PUBLIC');
      try {
        const [effective] = await sql`SELECT has_schema_privilege('anon','app','USAGE') AS allowed`;
        assert.equal(effective.allowed, true); await refused();
      } finally { await sql.unsafe('REVOKE USAGE ON SCHEMA app FROM PUBLIC'); }
    });
    await scenario('inherited API-role schema access is detected through effective privileges', async () => {
      await fixture.bootstrap.unsafe('GRANT ' + quote(fixture.runtime) + ' TO authenticated WITH INHERIT TRUE');
      await sql.unsafe('GRANT USAGE ON SCHEMA app TO ' + quote(fixture.runtime));
      try {
        const [effective] = await sql`SELECT has_schema_privilege('authenticated','app','USAGE') AS allowed`;
        assert.equal(effective.allowed, true); await refused();
      } finally {
        await sql.unsafe('REVOKE USAGE ON SCHEMA app FROM ' + quote(fixture.runtime));
        await fixture.bootstrap.unsafe('REVOKE ' + quote(fixture.runtime) + ' FROM authenticated');
      }
    });
    await scenario('unreviewed owner defaults are rejected both globally and for app', async () => {
      for (const scope of ['', ' IN SCHEMA app']) {
        await sql.unsafe('ALTER DEFAULT PRIVILEGES FOR ROLE postgres' + scope + ' GRANT SELECT ON TABLES TO ' + quote(fixture.runtime));
        try { await refused(); } finally {
          await sql.unsafe('ALTER DEFAULT PRIVILEGES FOR ROLE postgres' + scope + ' REVOKE SELECT ON TABLES FROM ' + quote(fixture.runtime));
        }
      } await verify();
    });
    await scenario('reviewed future API defaults do not permit exposed existing/new objects', async () => {
      await sql.unsafe('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA app GRANT SELECT ON TABLES TO authenticated');
      try {
        // Existing policy permits these known future defaults only because the
        // pinned candidates explicitly revoke their new-object API grants.
        await verify(); await sql.unsafe('CREATE TABLE app.synthetic_grant_probe(id integer)');
        try { await refused(); } finally { await sql.unsafe('DROP TABLE app.synthetic_grant_probe'); }
      } finally { await sql.unsafe('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA app REVOKE SELECT ON TABLES FROM authenticated'); }
      await verify();
    });
    await scenario('table, column-only and function exposure are rejected even without API schema USAGE', async () => {
      for (const [grant, revoke] of [
        ['GRANT SELECT ON app.profiles TO authenticated', 'REVOKE SELECT ON app.profiles FROM authenticated'],
        ['GRANT SELECT (username) ON app.profiles TO anon', 'REVOKE SELECT (username) ON app.profiles FROM anon'],
        ['GRANT EXECUTE ON FUNCTION app.touch_updated_at() TO authenticator', 'REVOKE EXECUTE ON FUNCTION app.touch_updated_at() FROM authenticator'],
      ]) {
        await sql.unsafe(grant); try { await refused(); } finally { await sql.unsafe(revoke); }
      } await verify();
    });
    console.info(JSON.stringify({ sqlScenariosPassed: passed, sqlScenariosFailed: failed, syntheticOnly: true, hostedConnections: 0,
      operation1Executed: false, originalErrorReproduced: true }));
    if (failed) process.exitCode = 1;
  } finally {
    if (client) await client.end({ timeout: 2 }); await fixture.cleanup();
    console.info(JSON.stringify({ cleanup: 'task-created disposable resources only' }));
  }
}
main().catch(() => { console.error('ISOLATED_GRANT_REGRESSION_BLOCKED; raw details suppressed.'); process.exitCode = 1; });

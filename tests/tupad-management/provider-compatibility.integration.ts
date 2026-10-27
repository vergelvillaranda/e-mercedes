/** Operation 2D: PostgreSQL semantics only, NOT managed Supabase compatibility.
 * Never loads environment files, hosted evidence, real records or API clients. */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import type { DatabaseConnection } from "../../src/db/connection";
import { recordSecurityEvent } from "../../src/lib/auth/audit";
import { createT3Disposable } from "./disposable";
import { privateImportMigrationArtifacts } from "../../src/features/tupad/management/private-import-gate";
import { BOUNDED_TUPAD_ROLES as R, TUPAD_AUTH_AUDIT_RIGHTS } from "../../src/features/tupad/management/bounded-runtime-gate";
import { tupadReadonlyGrantSql } from "../../src/features/tupad/management/runtime-privileges";

async function main() {
  assert.equal(process.argv.slice(2).join(" "), "--isolated-tupad-t3");
  for (const key of Object.keys(process.env)) if (/DATABASE|SUPABASE|^PG/.test(key)) delete process.env[key];
  Object.assign(process.env, { NODE_ENV: "test" });
  const fixture = await createT3Disposable(), clients: postgres.Sql[] = [];
  const { bootstrap, maintenance } = fixture;
  const singleton = globalThis as typeof globalThis & { ePesoDatabase?: DatabaseConnection };
  const previous = singleton.ePesoDatabase;
  const quote = (name: string) => { assert.match(name, /^[a-z][a-z0-9_]+$/); return '"' + name + '"'; };
  const database = quote(fixture.database);
  // Representative synthetic roles, NOT a verified list of real TEMP dependents.
  const services = ["supabase_auth_admin", "authenticator", "anon", "authenticated", "service_role", "supabase_storage_admin", "supabase_realtime_admin", "pgbouncer"];
  const names = Object.values(R), passwords = names.map(() => randomBytes(32).toString("hex"));
  const connect = (role: string, password: string) => {
    const client = postgres({ host: fixture.socket, database: fixture.database, username: role, password, ssl: false, prepare: false,
      max: 1, connect_timeout: 3, idle_timeout: 5, debug: false, onnotice() {}, connection: { statement_timeout: 10000, lock_timeout: 2000, application_name: "epeso-2d-synthetic" } });
    clients.push(client); return client;
  };
  const denied = (client: postgres.Sql, text: string) => assert.rejects(client.begin(tx => tx.unsafe(text)), { code: "42501" });
  let passed = 0, current = "setup";
  const scenario = async (name: string, run: () => Promise<void>) => { current = name; await run(); passed++; console.info(JSON.stringify({ scenario: name, result: "passed" })); };
  const rollback = new Error("SYNTHETIC_EXPECTED_ROLLBACK");
  try {
    const db = drizzle(maintenance, { schema: foundation, logger: false });
    await maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
    await migrate(db, { migrationsFolder: "drizzle", migrationsSchema: "drizzle", migrationsTable: "__drizzle_migrations" });
    await maintenance.begin(async tx => { for (const a of privateImportMigrationArtifacts(process.cwd()).slice(2)) await tx.unsafe(a.sql); });
    await seedFoundation(db);
    const actor = randomUUID(), [role] = await maintenance`SELECT id FROM app.roles WHERE key='STAFF'`;
    await maintenance`INSERT INTO auth.users(id) VALUES (${actor})`;
    await db.insert(foundation.profiles).values({ id: actor, roleId: role.id, fullName: "Fictional Compatibility Tester", username: "fictional_compatibility", accountStatus: "ACTIVE" });
    await db.insert(foundation.userProgramAssignments).values({ userId: actor, programKey: "TUPAD" });
    for (const [i, name] of names.entries()) await bootstrap.unsafe(`CREATE ROLE ${quote(name)} ${name === R.group ? "NOLOGIN" : "LOGIN"} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${passwords[i]}'`);
    await bootstrap.unsafe(`GRANT ${quote(R.group)} TO ${quote(R.login)} WITH INHERIT TRUE, ADMIN FALSE, SET FALSE`);
    for (const name of services.filter(name => !["anon", "authenticated", "service_role", "authenticator"].includes(name))) await bootstrap.unsafe(`CREATE ROLE ${quote(name)} NOLOGIN NOINHERIT`);
    await maintenance.unsafe(tupadReadonlyGrantSql(R.group, fixture.database));
    await maintenance.unsafe(`GRANT CONNECT ON DATABASE ${database} TO ${quote(R.login)},${quote(R.audit)}; GRANT USAGE ON SCHEMA app TO ${quote(R.audit)}`);
    for (const [table, rights] of Object.entries(TUPAD_AUTH_AUDIT_RIGHTS)) for (const [right, columns] of Object.entries(rights)) await maintenance.unsafe(`GRANT ${right.toUpperCase()} (${columns.map(quote).join(",")}) ON ${table.split(".").map(quote).join(".")} TO ${quote(R.audit)}`);
    const read = connect(R.login, passwords[names.indexOf(R.login)]), audit = connect(R.audit, passwords[names.indexOf(R.audit)]);
    const provider = connect("postgres", "");
    singleton.ePesoDatabase = { client: audit, db: drizzle(audit, { schema: foundation, logger: false }) };
    const acl = async () => (await maintenance`SELECT datacl::text AS acl FROM pg_database WHERE datname=current_database()`)[0].acl;
    const defaults = async () => Array.from(await maintenance`SELECT defaclrole,defaclnamespace,defaclobjtype,defaclacl::text AS acl FROM pg_default_acl ORDER BY defaclrole,defaclnamespace,defaclobjtype`);
    const assertTemp = async (role: string, expected: boolean) => assert.equal((await maintenance`SELECT has_database_privilege(${role},current_database(),'TEMP') AS allowed`)[0].allowed, expected);
    const plannedChange = async (tx: postgres.TransactionSql) => {
      await tx.unsafe(`GRANT TEMPORARY ON DATABASE ${database} TO ${services.map(quote).join(",")}`);
      await tx.unsafe(`REVOKE TEMPORARY ON DATABASE ${database} FROM PUBLIC`);
    };

    await scenario("PG17 isolated identity and exact membership enforce SELECT, NOLOGIN, SET FALSE and ADMIN FALSE", async () => {
      const [identity] = await read`SELECT current_database() AS db,current_user AS role,inet_server_addr() IS NULL AS local,current_setting('cluster_name') AS marker,current_setting('server_version_num')::int AS version`;
      assert.equal(identity.db, fixture.database); assert.equal(identity.role, R.login); assert.equal(identity.local, true); assert.equal(identity.marker, "epeso_t3_disposable"); assert.equal(identity.version, 170011);
      const edges = await maintenance`SELECT parent.rolname AS parent,child.rolname AS member,m.admin_option,m.inherit_option,m.set_option FROM pg_auth_members m JOIN pg_roles parent ON parent.oid=m.roleid JOIN pg_roles child ON child.oid=m.member WHERE parent.rolname IN (${R.login},${R.group},${R.audit}) OR child.rolname IN (${R.login},${R.group},${R.audit})`;
      assert.deepEqual(Array.from(edges), [{ parent: R.group, member: R.login, admin_option: false, inherit_option: true, set_option: false }]);
      const [flags] = await maintenance`SELECT bool_and(NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit)) AS restricted FROM pg_roles WHERE rolname IN (${R.login},${R.group},${R.audit})`;
      assert.equal(flags.restricted, true);
      assert.equal((await read`SELECT count(id)::int AS n FROM app.tupad_batches`)[0].n, 4);
      const noLogin = connect(R.group, passwords[names.indexOf(R.group)]); await assert.rejects(noLogin`SELECT 1`, { code: "28000" }); await noLogin.end({ timeout: 1 });
      await denied(read, `SET LOCAL ROLE ${quote(R.group)}`); await denied(read, `GRANT ${quote(R.group)} TO anon`);
    });
    await scenario("separate minimal audit credential executes existing LOGIN/LOGOUT but cannot access TUPAD", async () => {
      await recordSecurityEvent(actor, "LOGIN"); await recordSecurityEvent(actor, "LOGOUT");
      assert.equal((await maintenance`SELECT count(*)::int AS n FROM app.audit_logs`)[0].n, 2);
      for (const statement of ["SELECT id FROM app.tupad_people", "SELECT id FROM app.tupad_records", "UPDATE app.profiles SET account_status='ACTIVE'", "DELETE FROM app.audit_logs"]) await denied(audit, statement);
      await denied(read, "UPDATE app.profiles SET last_login_at=now()");
    });
    await maintenance.unsafe(`GRANT CONNECT,TEMPORARY ON DATABASE ${database} TO PUBLIC`);
    const baselineAcl = await acl(), baselineDefaults = await defaults();
    await scenario("direct runtime REVOKE cannot override effective PUBLIC TEMP", async () => {
      await maintenance.unsafe(`REVOKE TEMPORARY ON DATABASE ${database} FROM ${quote(R.login)}`);
      await assertTemp(R.login, true);
      await assert.rejects(read.begin(async tx => { await tx.unsafe("CREATE TEMP TABLE synthetic_temp(id int)"); throw rollback; }), rollback);
      assert.equal(await acl(), baselineAcl);
    });
    await scenario("pre-commit failure rolls back dependent grants and PUBLIC TEMP revoke atomically", async () => {
      await assert.rejects(maintenance.begin(async tx => { await plannedChange(tx); throw rollback; }), rollback);
      assert.equal(await acl(), baselineAcl); assert.deepEqual(await defaults(), baselineDefaults); await assertTemp(R.login, true);
    });
    await scenario("committed synthetic TEMP restriction preserves PUBLIC CONNECT and explicit dependent TEMP", async () => {
      await maintenance.begin(plannedChange);
      for (const name of [...names, ...services]) assert.equal((await maintenance`SELECT has_database_privilege(${name},current_database(),'CONNECT') AS allowed`)[0].allowed, true);
      assert.equal((await maintenance`SELECT EXISTS(SELECT 1 FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) a WHERE d.datname=current_database() AND a.grantee=0 AND a.privilege_type='CONNECT') AS allowed`)[0].allowed, true);
      for (const name of names) await assertTemp(name, false);
      for (const name of services) await assertTemp(name, true);
      assert.deepEqual(await defaults(), baselineDefaults);
    });
    await scenario("synthetic service roles can create TEMP; read/audit credentials actually cannot", async () => {
      for (const name of services) await provider.begin(async tx => { await tx.unsafe(`SET LOCAL ROLE ${quote(name)}`); await tx.unsafe("CREATE TEMP TABLE synthetic_service_temp(id int) ON COMMIT DROP"); });
      for (const client of [read, audit]) await denied(client, "CREATE TEMP TABLE forbidden_temp(id int)");
      // This is SQL role simulation, not real Auth/API/Storage/Realtime execution.
    });
    await scenario("existing reads and audit writes still work without TEMP or TUPAD write privileges", async () => {
      assert.equal((await read`SELECT count(id)::int AS n FROM app.tupad_batches`)[0].n, 4);
      await recordSecurityEvent(actor, "LOGIN");
      assert.equal((await maintenance`SELECT count(*)::int AS n FROM app.audit_logs`)[0].n, 3);
      await denied(read, "UPDATE app.tupad_records SET workflow_status='Pending'"); await denied(audit, "SELECT id FROM app.tupad_records");
      for (const name of services) assert.equal((await maintenance`SELECT has_schema_privilege(${name},'app','USAGE') AS allowed`)[0].allowed, false);
    });
    await scenario("unidentified future service still connects but loses TEMP: metadata cannot prove compatibility", async () => {
      await bootstrap.unsafe("CREATE ROLE synthetic_unknown_service NOLOGIN NOINHERIT");
      assert.equal((await maintenance`SELECT has_database_privilege('synthetic_unknown_service',current_database(),'CONNECT') AS allowed`)[0].allowed, true);
      await assertTemp("synthetic_unknown_service", false);
      await assert.rejects(provider.begin(async tx => { await tx.unsafe("SET LOCAL ROLE synthetic_unknown_service"); await tx.unsafe("CREATE TEMP TABLE forbidden_unknown(id int)"); }), { code: "42501" });
    });
    await scenario("membership-derived TEMP cannot be hidden by a direct login REVOKE", async () => {
      await assert.rejects(maintenance.begin(async tx => {
        await tx.unsafe(`GRANT TEMPORARY ON DATABASE ${database} TO ${quote(R.group)}; REVOKE TEMPORARY ON DATABASE ${database} FROM ${quote(R.login)}`);
        assert.equal((await tx`SELECT has_database_privilege(${R.login},current_database(),'TEMP') AS allowed`)[0].allowed, true); throw rollback;
      }), rollback);
      await assertTemp(R.login, false);
    });
    await scenario("schema-local function defaults cannot remove global PUBLIC execute; private USAGE blocks calls", async () => {
      await bootstrap.unsafe("CREATE ROLE synthetic_provider_creator NOLOGIN NOINHERIT");
      await provider.unsafe("CREATE SCHEMA synthetic_provider AUTHORIZATION synthetic_provider_creator");
      await provider.begin(async tx => {
        await tx.unsafe("SET LOCAL ROLE synthetic_provider_creator; ALTER DEFAULT PRIVILEGES IN SCHEMA synthetic_provider REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC; CREATE FUNCTION synthetic_provider.probe() RETURNS int LANGUAGE sql AS 'SELECT 1'");
      });
      // Inspect by catalog OID: resolving a qualified regprocedure name as the
      // maintenance role would itself require USAGE on this private fixture.
      assert.equal((await maintenance`SELECT has_function_privilege(${R.login},p.oid,'EXECUTE') AS allowed FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='synthetic_provider' AND p.proname='probe'`)[0].allowed, true);
      assert.equal((await maintenance`SELECT has_schema_privilege(${R.login},'synthetic_provider','USAGE') AS allowed`)[0].allowed, false);
      await denied(read, "SELECT synthetic_provider.probe()");
      await provider.unsafe("DROP SCHEMA synthetic_provider CASCADE");
      assert.deepEqual(await defaults(), baselineDefaults);
    });
    await scenario("planned rollback restores exact original database/default ACLs without touching records", async () => {
      await maintenance.begin(async tx => { await tx.unsafe(`GRANT TEMPORARY ON DATABASE ${database} TO PUBLIC; REVOKE TEMPORARY ON DATABASE ${database} FROM ${services.map(quote).join(",")}`); });
      assert.equal(await acl(), baselineAcl); assert.deepEqual(await defaults(), baselineDefaults);
      assert.equal((await maintenance`SELECT count(*)::int AS n FROM app.audit_logs`)[0].n, 3);
      assert.equal((await maintenance`SELECT count(*)::int AS n FROM app.tupad_records`)[0].n, 0);
      // Rollback restores provider baseline, NOT a safe runtime activation state.
      await assertTemp(R.login, true);
    });
    console.info(JSON.stringify({ sqlScenariosPassed: passed, sqlScenariosFailed: 0, postgresVersion: "17.11", hostedConnections: 0,
      providerServiceCompatibility: "UNVERIFIED: roles simulated, no managed services or pooler", capturedExceptionsApproved: false, productionGatesChanged: false }));
  } catch (error) {
    console.error(JSON.stringify({ failedScenario: current, code: /^[A-Z0-9_]{1,40}$/.test((error as { code?: string })?.code ?? "") ? (error as { code: string }).code : "SANITIZED_ASSERTION_FAILURE" }));
    process.exitCode = 1;
  } finally {
    if (previous) singleton.ePesoDatabase = previous; else delete singleton.ePesoDatabase;
    await Promise.allSettled(clients.map(client => client.end({ timeout: 1 })));
    await fixture.cleanup(); console.info(JSON.stringify({ cleanup: "only task-created network-disabled resources removed" }));
  }
}
main().catch(() => { process.exitCode = 1; });

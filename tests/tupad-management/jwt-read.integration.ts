/** Real synthetic ES256 signature verification + actual PostgreSQL RLS/RPC.
 * HTTP gateway is a TEST model, NOT genuine Supabase Auth or PostgREST. */
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { createT3Disposable } from "./disposable";
import { privateImportMigrationArtifacts } from "../../src/features/tupad/management/private-import-gate";
import { tupadPeople, tupadRecords } from "../../src/features/tupad/management/schema";
import { TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";
import { createIsolatedJwtReadPrototype, createLocalJwtVerifier, JWT_FIXTURE_GATEWAY, JWT_FIXTURE_ISSUER } from "../../src/features/tupad/management/jwt-read-prototype";

async function main() {
  assert.equal(process.argv.slice(2).join(" "), "--isolated-tupad-t3");
  for (const key of Object.keys(process.env)) if (/DATABASE|SUPABASE|^PG/.test(key)) delete process.env[key];
  Object.assign(process.env, { NODE_ENV: "test" });
  const fixture = await createT3Disposable(), clients: postgres.Sql[] = [];
  const { maintenance, bootstrap } = fixture;
  const key = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const publicKey = { ...key.publicKey.export({ format: "jwk" }), kid: "synthetic-es256-key", alg: "ES256", use: "sig" };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = (sub: string, claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}, signingKey = key.privateKey) => {
    const now = Math.floor(Date.now() / 1000);
    const message = encode({ alg: "ES256", typ: "JWT", kid: publicKey.kid, ...header }) + "." + encode({ sub, iss: JWT_FIXTURE_ISSUER, aud: "authenticated", role: "authenticated", iat: now - 1, exp: now + 300, ...claims });
    return message + "." + sign("sha256", Buffer.from(message), { key: signingKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
  };
  const connect = (role: string, password: string) => {
    const client = postgres({ host: fixture.socket, database: fixture.database, username: role, password, ssl: false, prepare: false,
      max: 1, connect_timeout: 3, idle_timeout: 5, debug: false, onnotice() {}, connection: { statement_timeout: 10000, application_name: "epeso-jwt-synthetic" } });
    clients.push(client); return client;
  };
  const deniedSql = (client: postgres.Sql, text: string) => assert.rejects(client.begin(tx => tx.unsafe(text)), { code: "42501" });
  let passed = 0, rejectedTokens = 0, current = "setup";
  const scenario = async (name: string, run: () => Promise<void>) => { current = name; await run(); passed++; console.info(JSON.stringify({ scenario: name, result: "passed" })); };
  let server: ReturnType<typeof createServer> | undefined;
  try {
    const db = drizzle(maintenance, { schema: foundation, logger: false });
    await maintenance.unsafe("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY)");
    await migrate(db, { migrationsFolder: "drizzle", migrationsSchema: "drizzle", migrationsTable: "__drizzle_migrations" });
    const artifacts = privateImportMigrationArtifacts(process.cwd());
    await maintenance.begin(async tx => { for (const a of artifacts.slice(2)) await tx.unsafe(a.sql); });
    await seedFoundation(db);
    current = "setup synthetic identities";
    const roles = Object.fromEntries((await maintenance`SELECT id,key FROM app.roles`).map(r => [r.key, r.id]));
    const ids = Object.fromEntries(["SUPER_ADMIN", "STAFF", "DISABLED", "OTHER", "UNASSIGNED", "SHADOW"].map(name => [name, randomUUID()]));
    const [shadowRole] = await db.insert(foundation.roles).values({ key: "SYNTHETIC_SHADOW", name: "Fictional non-system role", isSystem: false }).returning({ id: foundation.roles.id });
    for (const [name, id] of Object.entries(ids)) {
      await maintenance`INSERT INTO auth.users(id) VALUES (${id})`;
      await db.insert(foundation.profiles).values({ id, fullName: "Fictional JWT Tester", username: "fictional_jwt_" + name.toLowerCase(), roleId: name === "SHADOW" ? shadowRole.id : roles[name === "SUPER_ADMIN" ? "SUPER_ADMIN" : "STAFF"], accountStatus: name === "DISABLED" ? "DISABLED" : "ACTIVE" });
      if (!["SUPER_ADMIN", "UNASSIGNED"].includes(name)) await db.insert(foundation.userProgramAssignments).values({ userId: id, programKey: name === "OTHER" ? "SPES" : "TUPAD" });
    }
    const recordIds: string[] = [];
    current = "setup synthetic records";
    const importRun = randomUUID();
    await maintenance`INSERT INTO app.tupad_import_runs(id,manifest_digest,records,warnings,actor_id) VALUES (${importRun},${"a".repeat(64)},15,0,${ids.SUPER_ADMIN})`;
    for (let i = 0; i < 17; i++) {
      const historical = i < 15, batch = TUPAD_SOURCE_BATCHES[0];
      const [person] = await db.insert(tupadPeople).values({ firstName: "Fictional", lastName: "Participant " + String(i).padStart(2, "0"), contact: "SYNTHETIC-CONTACT-NEVER-RETURN", barangay: "Fictional Barangay", createdBy: ids.SUPER_ADMIN }).returning({ id: tupadPeople.id });
      const [record] = await db.insert(tupadRecords).values({ personId: person.id, batchId: batch.id, year: batch.year, tupadId: "SYNTHETIC-" + i,
        category: i < 13 ? "Beneficiaries" : "Applicants", participationKind: historical ? i < 13 ? "PAYROLL_WORKSHEET" : "DIDNT_WORK" : "MANUAL_ENTRY",
        applicationDecision: historical ? null : i === 16 ? "Approved" : "Pending Review", workflowStatus: historical ? null : "Pending",
        validationDisposition: "valid", submissionId: historical ? null : randomUUID(),
        ...(historical ? { sourceFile: "synthetic-jwt-fixture.xlsx", sourceSheet: i < 13 ? "PAYROLL" : "DIDNT WORK", sourceRow: i + 2, sourceArtifactSha256: "b".repeat(64), importRunId: importRun } : {}),
        createdBy: ids.SUPER_ADMIN, updatedBy: ids.SUPER_ADMIN }).returning({ id: tupadRecords.id });
      recordIds.push(record.id);
    }
    const secret = randomBytes(32).toString("hex");
    current = "setup gateway/NOLOGIN roles";
    await bootstrap.unsafe(`CREATE ROLE epeso_jwt_gateway_fixture LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${secret}'; CREATE ROLE epeso_jwt_reader_fixture NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; GRANT authenticated TO epeso_jwt_gateway_fixture WITH INHERIT FALSE, ADMIN FALSE, SET TRUE; ALTER ROLE authenticated PASSWORD '${secret}'`);
    // PUBLIC remains unchanged by the candidate; reproduce retained CONNECT/TEMP
    // only in this fresh synthetic database, not any existing project.
    await maintenance.unsafe(`GRANT CONNECT,TEMPORARY ON DATABASE "${fixture.database}" TO PUBLIC`);
    const provider = connect("postgres", "");
    const sql = readFileSync("src/features/tupad/management/prototypes/jwt-read-candidate.sql", "utf8");
    current = "setup isolated RLS/RPC candidate";
    await provider.begin(tx => tx.unsafe(sql));
    const gateway = connect(JWT_FIXTURE_GATEWAY, secret);
    const target = { kind: "disposable" as const, database: fixture.database, role: JWT_FIXTURE_GATEWAY, socket: fixture.socket };
    current = "setup pinned JWT verifier";
    const api = createIsolatedJwtReadPrototype({ client: gateway, target, publicKey });
    // Bound, loopback-only HTTP model: exactly one route and no raw SQL endpoint.
    server = createServer(async (request, response) => {
      response.setHeader("Cache-Control", "no-store"); response.setHeader("Content-Type", "application/json");
      if (request.url !== "/rest/v1/rpc/read_directory" || request.method !== "POST") { response.writeHead(404).end('{"error":"unavailable"}'); return; }
      try {
        let bytes = 0; const chunks: Buffer[] = [];
        for await (const chunk of request) { bytes += chunk.length; if (bytes > 16384) throw new Error(); chunks.push(Buffer.from(chunk)); }
        const result = await api.read(request.headers.authorization, JSON.parse(Buffer.concat(chunks).toString("utf8")));
        response.writeHead(result.ok ? 200 : result.error === "denied" ? 403 : result.error === "not_found" ? 404 : 400).end(JSON.stringify(result));
      } catch { response.writeHead(400).end('{"ok":false,"error":"validation"}'); }
    });
    await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
    const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
    const read = async (jwt: string | undefined, input: unknown = { directory: "Beneficiaries" }, headers: Record<string, string> = {}) => {
      const res = await fetch(base + "/rest/v1/rpc/read_directory", { method: "POST", headers: { "content-type": "application/json", ...(jwt ? { authorization: "Bearer " + jwt } : {}), ...headers }, body: JSON.stringify(input), signal: AbortSignal.timeout(10000) });
      return res.json() as ReturnType<typeof api.read>;
    };
    const success = (result: Awaited<ReturnType<typeof api.read>>) => {
      if (!result.ok) throw Object.assign(new Error("Synthetic read refused"), { code: "READ_RESULT_" + result.error.toUpperCase() });
      return result.data;
    };
    const denied = (result: unknown) => assert.deepEqual(result, { ok: false, error: "denied" });
    const countState = async () => JSON.stringify((await maintenance`SELECT (SELECT count(*)::int FROM app.tupad_records) AS records,(SELECT count(*)::int FROM app.tupad_people) AS people,(SELECT count(*)::int FROM app.audit_logs) AS audit`)[0]);
    const baseline = await countState();

    await scenario("signed synthetic JWT authorizes HTTP RPC list/detail; historical decisions stay null", async () => {
      const all = success(await read(token(ids.STAFF), { directory: "Beneficiaries", pageSize: 50 })); assert.equal(all.total, 14);
      assert.ok(all.rows.filter(r => r.participationKind === "PAYROLL_WORKSHEET").every(r => r.applicationDecision === null && r.workflowStatus === null));
      const applicants = success(await read(token(ids.STAFF), { directory: "Applicants" })); assert.equal(applicants.total, 3);
      assert.equal(applicants.rows.filter(r => r.participationKind === "DIDNT_WORK").length, 2);
      const detail = success(await read(token(ids.STAFF), { directory: "Applicants", id: recordIds[13] })); assert.equal(detail.rows[0].id, recordIds[13]);
      const admin = success(await read(token(ids.SUPER_ADMIN))); assert.equal(admin.total, 14); // existing assignment exception
    });
    await scenario("bounded stable pagination, literal search and invalid queries", async () => {
      const first = success(await read(token(ids.STAFF), { directory: "Beneficiaries", pageSize: 10 }));
      const second = success(await read(token(ids.STAFF), { directory: "Beneficiaries", page: 2, pageSize: 10 }));
      assert.equal(first.rows.length, 10); assert.equal(second.rows.length, 4); assert.ok(!first.rows.some(a => second.rows.some(b => a.id === b.id)));
      assert.deepEqual(success(await read(token(ids.STAFF), { directory: "Beneficiaries", pageSize: 10 })).rows, first.rows);
      for (const search of ["%", "_", "' OR true --", "SYNTHETIC-CONTACT-NEVER-RETURN"]) assert.equal(success(await read(token(ids.STAFF), { directory: "Beneficiaries", search })).total, 0);
      assert.equal(success(await read(token(ids.STAFF), { directory: "Applicants", search: "  Participant   13 " })).total, 1);
      for (const extra of [{ actorId: ids.SUPER_ADMIN }, { role: "SUPER_ADMIN" }, { pageSize: 1000 }, { id: "invalid" }, { directory: "SPES" }]) assert.deepEqual(await read(token(ids.STAFF), { directory: "Applicants", ...extra }), { ok: false, error: "validation" });
    });
    await scenario("missing/expired/malformed/forged JWT identity contexts are rejected cryptographically", async () => {
      const now = Math.floor(Date.now() / 1000), wrong = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
      const invalid = [undefined, "not-a-token", token(ids.STAFF, { exp: now - 1 }), token(ids.STAFF, { nbf: now + 3600 }), token(ids.STAFF, { iat: now + 3600 }),
        token(ids.STAFF, { iss: "https://forged.invalid/auth/v1" }), token(ids.STAFF, { aud: "other" }), token("not-a-uuid"), token(ids.STAFF, { role: "service_role" }),
        token(ids.STAFF, { is_anonymous: true }), token(ids.STAFF, {}, { alg: "HS256" }), token(ids.STAFF, {}, { alg: "none" }), token(ids.STAFF, {}, { kid: "unknown" }),
        token(ids.STAFF, {}, {}, wrong.privateKey), token(ids.STAFF, { exp: undefined }), token(ids.STAFF, { aud: undefined })];
      const valid = token(ids.STAFF), parts = valid.split("."); parts[1] = encode({ sub: ids.SUPER_ADMIN, iss: JWT_FIXTURE_ISSUER, aud: "authenticated", role: "authenticated", iat: now - 1, exp: now + 300 }); invalid.push(parts.join("."));
      for (const jwt of invalid) { denied(await read(jwt)); rejectedTokens++; }
      denied(await read(undefined, { directory: "Beneficiaries" }, { "x-user-id": ids.SUPER_ADMIN, "x-jwt-claims": JSON.stringify({ sub: ids.SUPER_ADMIN }) }));
    });
    await scenario("database denies disabled, missing, unassigned, cross-program and non-system identities without counts", async () => {
      for (const id of [ids.DISABLED, ids.OTHER, ids.UNASSIGNED, ids.SHADOW, randomUUID()]) {
        for (const query of [{ directory: "Beneficiaries" }, { directory: "Applicants", id: recordIds[13] }]) denied(await read(token(id, { user_role: "SUPER_ADMIN", permissions: ["tupad.view"], programs: ["TUPAD"] }), query));
      }
    });
    await scenario("revoked database permission and disabled profile override still-valid signed tokens", async () => {
      const jwt = token(ids.STAFF), [permission] = await maintenance`SELECT id FROM app.permissions WHERE key='tupad.view'`;
      await maintenance`DELETE FROM app.role_permissions WHERE role_id=${roles.STAFF} AND permission_id=${permission.id}`;
      try { denied(await read(jwt)); } finally { await maintenance`INSERT INTO app.role_permissions(role_id,permission_id) VALUES (${roles.STAFF},${permission.id})`; }
      await maintenance`UPDATE app.profiles SET account_status='DISABLED' WHERE id=${ids.STAFF}`;
      try { denied(await read(jwt)); } finally { await maintenance`UPDATE app.profiles SET account_status='ACTIVE' WHERE id=${ids.STAFF}`; }
      assert.equal(success(await read(jwt)).total, 14);
    });
    await scenario("direct table/auth/audit/import access, role escalation and writes are denied", async () => {
      for (const statement of ["SELECT id FROM app.tupad_records", "SELECT * FROM app.profiles", "SELECT * FROM auth.users", "SELECT * FROM app.audit_logs", "SELECT * FROM app.tupad_private_import_rows", "UPDATE app.tupad_records SET workflow_status='Released'", "TRUNCATE app.tupad_records", "SET LOCAL ROLE epeso_jwt_reader_fixture", "SET LOCAL ROLE postgres", "CREATE ROLE forbidden_escalation"]) await deniedSql(gateway, statement);
      const noLogin = connect("authenticated", secret); await assert.rejects(noLogin`SELECT 1`, { code: "28000" }); await noLogin.end({ timeout: 1 });
      await assert.rejects(gateway.begin(async tx => { await tx.unsafe("SET LOCAL ROLE authenticated"); await tx.unsafe("SELECT id FROM app.tupad_records"); }), { code: "42501" });
    });
    await scenario("manually supplied GUC/header does not authenticate a raw unprivileged SQL caller", async () => {
      const c = JSON.stringify({ sub: ids.SUPER_ADMIN, iss: JWT_FIXTURE_ISSUER, aud: "authenticated", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 300 });
      await assert.rejects(fixture.runtimeA.begin(async tx => { await tx`SELECT set_config('request.jwt.claims',${c},true)`; await tx.unsafe("SELECT epeso_tupad_api_fixture.read_directory('{}'::jsonb)"); }), { code: "42501" });
      await deniedSql(fixture.runtimeA, "SET LOCAL ROLE authenticated");
      await assert.rejects(gateway.begin(async tx => { await tx.unsafe("SET LOCAL ROLE authenticated"); await tx.unsafe("SELECT epeso_tupad_api_fixture.read_directory('{}'::jsonb)"); }), { code: "42501" }); // no verified context persists
      // The trusted gateway SQL credential CAN install claims; this is the
      // documented trust boundary, never claimed to be independent DB JWT verification.
    });
    await scenario("RLS itself filters the non-owner definer without relying solely on RPC checks", async () => {
      await provider.begin(async tx => {
        await tx.unsafe("SET LOCAL ROLE epeso_jwt_reader_fixture");
        const [rows] = await tx`SELECT count(id)::int AS n FROM app.tupad_records`; assert.equal(rows.n, 0);
      });
      const flags = await maintenance`SELECT c.relname,c.relrowsecurity,pg_get_userbyid(c.relowner) AS owner FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='app' AND c.relname IN('tupad_people','tupad_records','tupad_batches')`;
      assert.equal(flags.length, 3); assert.ok(flags.every(r => r.relrowsecurity && r.owner !== "epeso_jwt_reader_fixture"));
      await assert.rejects(provider.begin(async tx => { await tx.unsafe("SET LOCAL ROLE epeso_jwt_reader_fixture"); await tx.unsafe("UPDATE app.tupad_records SET version=version+1"); }), { code: "42501" });
      // Test-only probe has NO explicit authorization predicate: row visibility
      // must come from RLS itself, under the same non-owner function principal.
      // It is never part of the candidate or served by the HTTP gateway.
      await provider.unsafe("CREATE FUNCTION epeso_tupad_api_fixture.rls_probe_fixture() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS 'SELECT count(id)::int FROM app.tupad_records'; ALTER FUNCTION epeso_tupad_api_fixture.rls_probe_fixture() OWNER TO epeso_jwt_reader_fixture; REVOKE ALL ON FUNCTION epeso_tupad_api_fixture.rls_probe_fixture() FROM PUBLIC; GRANT EXECUTE ON FUNCTION epeso_tupad_api_fixture.rls_probe_fixture() TO authenticated");
      try {
        const verify = createLocalJwtVerifier(publicKey);
        for (const [id, expected] of [[ids.STAFF, 17], [ids.DISABLED, 0], [ids.OTHER, 0], [ids.UNASSIGNED, 0], [randomUUID(), 0]] as const) {
          const verified = await verify("Bearer " + token(id));
          await gateway.begin(async tx => {
            await tx.unsafe("SET LOCAL ROLE authenticated"); await tx`SELECT set_config('request.jwt.claims',${JSON.stringify(verified)},true)`;
            assert.equal((await tx`SELECT epeso_tupad_api_fixture.rls_probe_fixture() AS n`)[0].n, expected);
          });
        }
      } finally { await provider.unsafe("DROP FUNCTION epeso_tupad_api_fixture.rls_probe_fixture()"); }
    });
    await scenario("elevated gateway/definer roles and unexpected memberships fail closed", async () => {
      await bootstrap.unsafe("ALTER ROLE epeso_jwt_reader_fixture BYPASSRLS");
      try { assert.deepEqual(await read(token(ids.STAFF)), { ok: false, error: "unavailable" }); }
      finally { await bootstrap.unsafe("ALTER ROLE epeso_jwt_reader_fixture NOBYPASSRLS"); }
      await bootstrap.unsafe("GRANT pg_read_all_data TO epeso_jwt_gateway_fixture WITH INHERIT TRUE, ADMIN FALSE, SET FALSE");
      try { assert.deepEqual(await read(token(ids.STAFF)), { ok: false, error: "unavailable" }); }
      finally { await bootstrap.unsafe("REVOKE pg_read_all_data FROM epeso_jwt_gateway_fixture"); }
      assert.equal(success(await read(token(ids.STAFF))).total, 14);
    });
    await scenario("no unwanted columns, provenance, personal contact, arbitrary endpoints or existence leakage", async () => {
      const result = await read(token(ids.STAFF), { directory: "Beneficiaries", pageSize: 50 });
      const json = JSON.stringify(result); for (const forbidden of ["contact", "SYNTHETIC-CONTACT", "source_file", "sourceFile", "birthdate", "createdBy", "submissionId", "password", "token"]) assert.ok(!json.includes(forbidden));
      assert.deepEqual(await read(token(ids.STAFF), { directory: "Applicants", id: recordIds[0] }), { ok: false, error: "not_found" });
      assert.deepEqual(await read(token(ids.STAFF), { directory: "Applicants", id: randomUUID() }), { ok: false, error: "not_found" });
      for (const path of ["/rest/v1/tupad_records", "/rest/v1/rpc/lo_create", "/rest/v1/rpc/sql", "/rest/v1/profiles"]) assert.equal((await fetch(base + path)).status, 404);
    });
    await scenario("PUBLIC TEMP and native large-object privileges remain; API is not arbitrary SQL", async () => {
      const [capabilities] = await gateway`SELECT has_database_privilege(current_user,current_database(),'TEMP') AS temp,has_function_privilege(current_user,'pg_catalog.lo_create(oid)','EXECUTE') AS large_objects`;
      assert.equal(capabilities.temp, true); assert.equal(capabilities.large_objects, true);
      assert.equal(success(await read(token(ids.STAFF))).total, 14);
    });
    await scenario("malformed database queries and unexpected errors are sanitized", async () => {
      const verified = await createLocalJwtVerifier(publicKey)("Bearer " + token(ids.STAFF));
      await assert.rejects(gateway.begin(async tx => { await tx.unsafe("SET LOCAL ROLE authenticated"); await tx`SELECT set_config('request.jwt.claims',${JSON.stringify(verified)},true)`; await tx.unsafe("SELECT epeso_tupad_api_fixture.read_directory('{\"directory\":\"Beneficiaries\",\"search\":\"\",\"page\":1,\"pageSize\":10,\"actorId\":\"forged\"}')"); }), { code: "22023" });
      await provider.unsafe("ALTER FUNCTION epeso_tupad_api_fixture.read_directory(jsonb) RENAME TO temporarily_unavailable");
      try { assert.deepEqual(await read(token(ids.STAFF)), { ok: false, error: "unavailable" }); }
      finally { await provider.unsafe("ALTER FUNCTION epeso_tupad_api_fixture.temporarily_unavailable(jsonb) RENAME TO read_directory"); }
    });
    await scenario("hosted/elevated targets cannot be used and claim context does not survive transactions", async () => {
      const refused = createIsolatedJwtReadPrototype({ client: maintenance, target, publicKey }); assert.deepEqual(await refused.read("Bearer " + token(ids.STAFF), { directory: "Applicants" }), { ok: false, error: "unavailable" });
      const foreign = postgres({ host: "example.invalid", database: "postgres", username: JWT_FIXTURE_GATEWAY, ssl: { rejectUnauthorized: true }, prepare: false }); clients.push(foreign);
      const locked = createIsolatedJwtReadPrototype({ client: foreign, target, publicKey }); assert.deepEqual(await locked.read("Bearer " + token(ids.STAFF), { directory: "Applicants" }), { ok: false, error: "unavailable" });
      assert.equal((await gateway`SELECT nullif(current_setting('request.jwt.claims',true),'') IS NULL AS clean`)[0].clean, true);
      assert.equal((await gateway`SELECT current_user AS role`)[0].role, JWT_FIXTURE_GATEWAY);
      assert.equal(await countState(), baseline); assert.deepEqual(privateImportMigrationArtifacts(process.cwd()).map(a => a.hash), artifacts.map(a => a.hash));
    });
    console.info(JSON.stringify({ scenariosPassed: passed, scenariosFailed: 0, invalidTokensRejected: rejectedTokens, hostedConnections: 0,
      verification: "real ES256 signatures via installed Supabase SDK + real PostgreSQL RLS; TEST HTTP gateway, NOT PostgREST or Supabase Auth", migrationsUnchanged: true, authAuditUnchanged: true }));
  } catch (error) {
    const codes: string[] = []; for (let e = error, i = 0; e && i < 4; e = (e as { cause?: unknown }).cause, i++) {
      const code = (e as { code?: string }).code; if (/^[A-Z0-9_]{1,40}$/.test(code ?? "")) codes.push(code!);
    }
    console.error(JSON.stringify({ failedScenario: current, codes, category: error instanceof TypeError ? "FIXTURE_TYPE" : "SANITIZED_ASSERTION_FAILURE" })); process.exitCode = 1;
  }
  finally {
    if (server) { server.closeAllConnections(); await new Promise<void>(resolve => server!.close(() => resolve())); }
    await Promise.allSettled(clients.map(client => client.end({ timeout: 1 })));
    await fixture.cleanup(); console.info(JSON.stringify({ cleanup: "test HTTP server and task-created network-disabled PostgreSQL removed" }));
  }
}
main().catch(() => { process.exitCode = 1; });

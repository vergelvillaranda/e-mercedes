import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const fixture = "tests/tupad-persistence/next-fixture/";
const source = readFileSync(fixture + "job-referrals-network-guard.cjs", "utf8");
const socket = "/tmp/e-peso-lp-socket.H50yECIx/s/.s.PGSQL.5432";
function guard(env: Record<string, string | undefined> = { JOB_REFERRALS_ACTION_FIXTURE: "isolated-only" }) {
  let connections = 0;
  const unexpected = () => { throw new Error("UNGUARDED_NETWORK_CALL"); };
  class Socket { connect(...args: unknown[]) { connections++; return args; } }
  const modules: Record<string, Record<string, unknown>> = {
    "node:net": { Socket },
    "node:http": { request: unexpected, get: unexpected },
    "node:https": { request: unexpected, get: unexpected },
    "node:tls": { connect: unexpected },
    "node:dgram": { createSocket: unexpected },
    "node:dns": { lookup: unexpected, resolve4: unexpected, reverse: unexpected, promises: { lookup: unexpected, resolve6: unexpected, reverse: unexpected } },
  };
  const context = vm.createContext({ process: { env }, require: (name: string) => {
    assert.ok(Object.hasOwn(modules, name)); return modules[name];
  } });
  vm.runInContext(source, context);
  return { Socket, modules, context, connections: () => connections,
    blocked: () => vm.runInContext("globalThis[Symbol.for('epeso.job_referrals.fixture.egress')].blocked", context) as number };
}

test("compiled fixture refuses missing opt-in and ambient live service configuration", () => {
  for (const env of [{}, { JOB_REFERRALS_ACTION_FIXTURE: "production" },
    { JOB_REFERRALS_ACTION_FIXTURE: "isolated-only", DATABASE_URL: "synthetic-canary" },
    { JOB_REFERRALS_ACTION_FIXTURE: "isolated-only", DATABASE_MIGRATION_URL: "synthetic-canary" },
    { JOB_REFERRALS_ACTION_FIXTURE: "isolated-only", NEXT_PUBLIC_SUPABASE_URL: "synthetic-canary" },
    { JOB_REFERRALS_ACTION_FIXTURE: "isolated-only", SUPABASE_SECRET_KEY: "synthetic-canary" }]) {
    assert.throws(() => guard(env), /JOB_REFERRALS_ISOLATED_PROCESS_CONFIGURATION_REFUSED/);
  }
});
test("compiled egress guard permits only the approved PostgreSQL Unix socket", () => {
  const g = guard(), client = new g.Socket();
  for (const args of [[socket], [{ path: socket }], [[{ path: socket }, () => {}]]]) client.connect(...args);
  assert.equal(g.connections(), 3); assert.equal(g.blocked(), 0);
});
test("compiled egress guard blocks TCP IPv4, IPv6, loopback and other Unix sockets", () => {
  const g = guard(), client = new g.Socket();
  const attempts = [[443, "example.invalid"], [{ host: "127.0.0.1", port: 4321 }], [{ host: "::1", port: 5432 }],
    [{ host: "supabase.invalid", port: 5432 }], ["/tmp/unapproved.sock"], [[{ host: "127.0.0.1", port: 80 }]], []];
  for (const args of attempts) assert.throws(() => client.connect(...args), /JOB_REFERRALS_ISOLATED_EGRESS_REFUSED/);
  assert.equal(g.connections(), 0); assert.equal(g.blocked(), attempts.length);
});
test("compiled egress guard denies HTTP, HTTPS, TLS, DNS and UDP without invoking originals", async () => {
  const g = guard(); let blocked = 0;
  for (const name of ["node:http", "node:https", "node:tls", "node:dgram", "node:dns"]) {
    for (const method of Object.values(g.modules[name])) if (typeof method === "function") {
      assert.throws(() => method("synthetic-canary"), /JOB_REFERRALS_ISOLATED_EGRESS_REFUSED/); blocked++;
    }
  }
  for (const method of Object.values(g.modules["node:dns"].promises as Record<string, (...args: unknown[]) => Promise<unknown>>)) {
    await assert.rejects(method("synthetic-canary"), /JOB_REFERRALS_ISOLATED_EGRESS_REFUSED/); blocked++;
  }
  await assert.rejects(vm.runInContext("fetch('https://supabase.invalid')", g.context), /JOB_REFERRALS_ISOLATED_EGRESS_REFUSED/);
  assert.equal(g.connections(), 0); assert.equal(g.blocked(), blocked + 1);
});
test("compiled fixture permits numeric listener binding without DNS or outbound TCP", async () => {
  const g = guard();
  const lookup = g.modules["node:dns"].lookup as (host: string, options: unknown, callback?: (...args: unknown[]) => void) => void;
  const answer = await new Promise<unknown[]>(resolve => lookup("127.0.0.1", (...args: unknown[]) => resolve(args)));
  assert.equal(JSON.stringify(answer), '[null,"127.0.0.1",4]');
  const all = await new Promise<unknown[]>(resolve => lookup("127.0.0.1", { all: true }, (...args) => resolve(args)));
  assert.equal(JSON.stringify(all), '[null,[{"address":"127.0.0.1","family":4}]]');
  assert.throws(() => lookup("localhost", () => {}), /JOB_REFERRALS_ISOLATED_EGRESS_REFUSED_DNS/);
  assert.throws(() => new g.Socket().connect({ host: "127.0.0.1", port: 4321 }), /JOB_REFERRALS_ISOLATED_EGRESS_REFUSED_SOCKET/);
  assert.equal(g.connections(), 0); assert.equal(g.blocked(), 2);
});
test("compiled JobReferral fixture uses mocked identity and private SQL, never application environment files", () => {
  const runtime = readFileSync(fixture + "job-referrals-runtime.ts", "utf8");
  const auth = readFileSync(fixture + "job-referrals-mock-auth.ts", "utf8");
  assert.match(runtime, /JOB_REFERRALS_ISOLATED_DB_TARGET_REFUSED/);
  assert.match(runtime, /jr_fixture_/); assert.match(runtime, /jr_runtime_/);
  assert.match(auth, /jr-fixture-user/); assert.match(auth, /egress/);
  for (const text of [runtime, auth]) assert.doesNotMatch(text, /getDatabase\(|loadEnv|dotenv|DATABASE_URL|createServerClient|supabase-js/);
  assert.match(readFileSync(fixture + "app/job-referrals/job-referrals-action-controls.tsx", "utf8"), /features\/job-referrals\/persistence\/actions/);
  assert.doesNotMatch(readFileSync("src/features/job-referrals/job-referral-workspace.tsx", "utf8"), /persistence\/actions|JOB_REFERRALS_ACTION_FIXTURE/);
});

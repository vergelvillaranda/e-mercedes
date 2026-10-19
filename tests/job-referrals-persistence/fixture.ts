/** TEST ONLY. Fresh synthetic DB on the already approved disposable cluster.
 * No automatic container start, URL configuration, .env loading or live fallback.
 */
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import postgres from "postgres";

const root = "/home/vergelvillaranda/e-peso-mercedes-isolated-db/LP-2026-10-14-9kTimlx0";
const socket = "/tmp/e-peso-lp-socket.H50yECIx/s";
const marker = "e_peso_lp_9ktimlx0";
const clients: ReturnType<typeof postgres>[] = [];
export async function closeJobReferralFixture() {
  const closed = await Promise.allSettled(clients.map(client => client.end({ timeout: 3 })));
  if (closed.some(item => item.status === "rejected")) throw new Error("ISOLATED_CLOSE_FAILED");
}

export async function createJobReferralFixture(check: (value: unknown) => asserts value) {
  if (!["--isolated-job-referrals", "--isolated-job-referrals --next-actions"].includes(process.argv.slice(2).join(" "))) throw new Error("EXPLICIT_ISOLATED_JOB_REFERRALS_OPT_IN_REQUIRED");
  if (realpathSync(".") !== "/home/vergelvillaranda/e-peso-mercedes") throw new Error("WORKSPACE_REFUSED");
  for (const key of Object.keys(process.env)) if (/DATABASE|SUPABASE/.test(key)) delete process.env[key];
  const info = JSON.parse(execFileSync("/usr/bin/podman", ["--remote=false", "--root", root + "/storage", "--runroot", root + "/run", "--tmpdir", root + "/tmp", "--storage-driver", "vfs", "--events-backend", "none", "inspect", "e-peso-lp-9ktimlx0"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }))[0];
  check(info.State.Running === true && info.HostConfig.NetworkMode === "none" && Object.keys(info.HostConfig.PortBindings ?? {}).length === 0);
  check(info.Image === "589f742565e4f6d22149176b032974f55f8201a8a37b71ed587ec5c6902e689f" && info.Config.Labels.purpose === "e-peso-isolated-lp");
  check(info.Mounts.length === 3 && info.Mounts.every((mount: { Source: string; Destination: string }) =>
    (mount.Source.startsWith(root + "/storage/volumes/") && mount.Destination === "/var/lib/postgresql/data") ||
    (mount.Source === "/tmp/e-peso-lp-hba.conf" && mount.Destination === "/fixture_hba") ||
    (mount.Source === socket && mount.Destination === "/socket")));
  const parent = lstatSync("/tmp/e-peso-lp-socket.H50yECIx");
  check(parent.uid === process.getuid?.() && (parent.mode & 0o777) === 0o700 && !parent.isSymbolicLink());
  check(realpathSync(socket) === socket && realpathSync(root) === root);

  const suffix = randomBytes(5).toString("hex"), database = `jr_fixture_${suffix}`, owner = `jr_owner_${suffix}`, runtime = `jr_runtime_${suffix}`;
  const ownerPassword = randomBytes(32).toString("hex"), runtimePassword = randomBytes(32).toString("hex");
  function connect(user: string, password: string, db: string, label: string) {
    if (!["postgres", owner, runtime].includes(user) || !["postgres", database].includes(db) || !/^e-peso-job-referrals-[a-z0-9-]+$/.test(label)) throw new Error("TARGET_REFUSED");
    const options: postgres.Options<Record<string, postgres.PostgresType>> & { max_pipeline: number } = {
      host: socket, port: 5432, database: db, username: user, password, ssl: false, prepare: false,
      max: 1, max_pipeline: 1, connect_timeout: 3, idle_timeout: 5, debug: false, onnotice() {},
      connection: { application_name: label, TimeZone: "UTC", statement_timeout: 10000, lock_timeout: 5000 },
    };
    const client = postgres(options); clients.push(client); return client;
  }
  async function guard(client: ReturnType<typeof postgres>, db: string, user: string) {
    const [row] = await client`SELECT current_setting('cluster_name') AS marker,current_database() AS db,current_user AS who,
      inet_server_addr() IS NULL AS local,current_setting('listen_addresses') AS listen`;
    check(row.marker === marker && row.db === db && row.who === user && row.local && row.listen === "");
  }
  const bootstrap = connect("postgres", "", "postgres", "e-peso-job-referrals-preflight");
  await guard(bootstrap, "postgres", "postgres");
  // Session-only logging controls, before ephemeral credential DDL. No plaintext
  // credentials are saved or emitted; errors are sanitized by the outer harness.
  await bootstrap.unsafe("SET log_statement='none'; SET log_min_error_statement='panic'");
  const [absent] = await bootstrap`SELECT NOT EXISTS(SELECT 1 FROM pg_database WHERE datname=${database}) AS db,
    NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN (${owner},${runtime})) AS roles`;
  check(absent.db && absent.roles);
  await bootstrap.unsafe(`CREATE ROLE ${owner} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${ownerPassword}'`);
  await bootstrap.unsafe(`CREATE ROLE ${runtime} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${runtimePassword}'`);
  await bootstrap.unsafe(`CREATE DATABASE ${database} OWNER ${owner}`);
  const maintenance = connect(owner, ownerPassword, database, "e-peso-job-referrals-maintenance");
  await guard(maintenance, database, owner);
  // Changes ONLY in the new fixture database. Never shared Supabase ACLs.
  await maintenance.unsafe(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC; GRANT CONNECT ON DATABASE ${database} TO ${runtime}; REVOKE ALL ON SCHEMA public FROM PUBLIC`);
  const runtimeA = connect(runtime, runtimePassword, database, "e-peso-job-referrals-runtime-a");
  const runtimeB = connect(runtime, runtimePassword, database, "e-peso-job-referrals-runtime-b");
  await guard(runtimeA, database, runtime); await guard(runtimeB, database, runtime);
  return { bootstrap, maintenance, runtimeA, runtimeB, database, owner, runtime, runtimePassword, guard };
}

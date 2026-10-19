/** Explicit Phase 3A operator harness. No downloads, environment-file loading,
 * hosted access, existing-volume writes, global Podman changes or live fallback.
 * Reuses existing SPES fixture identity/mount expectations in a fresh cluster.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, existsSync } from "node:fs";
import postgres from "postgres";

const root = "/home/vergelvillaranda/e-peso-mercedes-isolated-db/LP-2026-10-14-9kTimlx0";
const name = "e-peso-lp-9ktimlx0", image = "589f742565e4f6d22149176b032974f55f8201a8a37b71ed587ec5c6902e689f";
const socket = "/tmp/e-peso-lp-socket.H50yECIx/s", parent = "/tmp/e-peso-lp-socket.H50yECIx";
const base = ["--remote=false", "--root", root + "/storage", "--runroot", root + "/run", "--tmpdir", root + "/tmp", "--storage-driver", "vfs", "--events-backend", "none"];
const suffix = randomBytes(5).toString("hex"), preserved = name + "-preserved-phase3a-" + suffix, volume = "e-peso-phase3a-" + suffix;
let renamed = false, created = false, volumeCreated = false, originalId = "", originalVolume = "";
const output = (value: unknown) => process.stdout.write(JSON.stringify(value) + "\n");
function stop(): never { throw new Error("DISPOSABLE_PHASE3A_SAFETY_STOP"); }
function pod(args: string[]) { return execFileSync("/usr/bin/podman", [...base, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
function inspect() { return JSON.parse(pod(["inspect", name]))[0]; }
function assertFresh(info: ReturnType<typeof inspect>) {
  if (info.Config.Labels.phase3a !== suffix || info.Config.Labels.purpose !== "e-peso-isolated-lp" || info.Image !== image ||
    info.HostConfig.NetworkMode !== "none" || Object.keys(info.HostConfig.PortBindings ?? {}).length || info.Mounts.length !== 3 ||
    !info.Mounts.some((m: { Name?: string }) => m.Name === volume)) stop();
}
async function run(file: string) {
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const result = await new Promise<number | null>((resolve, reject) => {
    const child = spawn(process.execPath, ["--conditions=react-server", "--import", "tsx", file, "--isolated-spes"], { env, stdio: ["ignore", "pipe", "pipe"] });
    // Existing runners emit only fixed scenario names/categories and counts.
    child.stdout.on("data", data => process.stdout.write(data));
    child.stderr.on("data", data => process.stderr.write(data));
    child.on("error", reject); child.on("close", resolve);
  });
  if (result !== 0) throw new Error("DISPOSABLE_SUITE_FAILED");
}
async function main() {
  if (process.argv.slice(2).join(" ") !== "--phase3a-disposable" || process.cwd() !== "/home/vergelvillaranda/e-peso-mercedes") stop();
  for (const key of Object.keys(process.env)) if (/DATABASE|SUPABASE|^PG/.test(key)) delete process.env[key];
  for (const p of [root, parent]) { const s = lstatSync(p); if (!s.isDirectory() || s.isSymbolicLink() || s.uid !== process.getuid?.() || (s.mode & 0o077)) stop(); }
  const socketInfo = lstatSync(socket), hba = lstatSync("/tmp/e-peso-lp-hba.conf");
  if (!socketInfo.isDirectory() || socketInfo.isSymbolicLink() || socketInfo.uid !== process.getuid?.() || readdirSync(socket).length ||
    !hba.isFile() || hba.isSymbolicLink() || hba.uid !== process.getuid?.() ||
    readFileSync("/tmp/e-peso-lp-hba.conf", "utf8") !== "local all postgres trust\nlocal all all scram-sha-256\nhost all all 0.0.0.0/0 reject\nhost all all ::0/0 reject\n") stop();
  const old = inspect();
  if (old.State.Running || old.Config.Labels.purpose !== "e-peso-isolated-lp" || old.Image !== image || old.HostConfig.NetworkMode !== "none" ||
    Object.keys(old.HostConfig.PortBindings ?? {}).length || old.Mounts.length !== 3) stop();
  originalId = old.Id;
  originalVolume = old.Mounts.find((m: { Destination: string }) => m.Destination === "/var/lib/postgresql/data")?.Name;
  if (!originalVolume || originalVolume !== "12c04910f949b57a31c347cfc026af282771db6f28a19d3df5d6095463abe905") stop();
  if (JSON.parse(pod(["image", "inspect", image]))[0].Id !== image) stop();
  pod(["rename", name, preserved]); renamed = true;
  pod(["volume", "create", "--label", "purpose=e-peso-phase3a", "--label", "phase3a=" + suffix, volume]); volumeCreated = true;
  pod(["create", "--pull", "never", "--name", name, "--label", "purpose=e-peso-isolated-lp", "--label", "phase3a=" + suffix,
    "--network", "none", "--cgroups", "disabled", "--security-opt", "label=disable", "--log-driver", "none",
    "--mount", `type=volume,src=${volume},dst=/var/lib/postgresql/data`,
    "--mount", "type=bind,src=/tmp/e-peso-lp-hba.conf,dst=/fixture_hba,ro=true",
    "--mount", `type=bind,src=${socket},dst=/socket`, "--env", "POSTGRES_HOST_AUTH_METHOD=trust", image,
    "postgres", "-c", "cluster_name=e_peso_lp_9ktimlx0", "-c", "listen_addresses=", "-c", "unix_socket_directories=/socket,/var/run/postgresql",
    "-c", "hba_file=/fixture_hba", "-c", "log_statement=none", "-c", "log_min_error_statement=panic"]); created = true;
  assertFresh(inspect()); pod(["start", name]);
  let ready = false;
  for (let n = 0; n < 100; n++) {
    try { if (pod(["exec", name, "cat", "/proc/1/comm"]) === "postgres" && existsSync(socket + "/.s.PGSQL.5432")) { ready = true; break; } } catch { /* Only task-owned startup. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!ready) stop(); assertFresh(inspect());
  const sql = postgres({ host: socket, database: "postgres", username: "postgres", password: "", ssl: false, prepare: false, max: 1, connect_timeout: 3, debug: false, onnotice() {} });
  try {
    const [id] = await sql`SELECT current_setting('cluster_name') AS marker,inet_server_addr() IS NULL AS local,
      current_setting('listen_addresses') AS listen,current_setting('server_version_num')::int AS version`;
    const databases = await sql`SELECT datname FROM pg_database ORDER BY datname`;
    if (id.marker !== "e_peso_lp_9ktimlx0" || !id.local || id.listen !== "" || id.version !== 170011 ||
      JSON.stringify(databases.map(d => d.datname)) !== JSON.stringify(["postgres", "template0", "template1"])) stop();
    // This cluster/volume was just created and has no other users/services.
    // These defaults are NOT part of the runtime plan or a hosted proposal.
    await sql.unsafe("REVOKE ALL ON DATABASE postgres,template0,template1 FROM PUBLIC");
  } finally { await sql.end({ timeout: 3 }); }
  output({ isolation: "verified", postgres: "17.11", network: "none", ports: 0, originalVolume: "untouched", freshClusterOnlyPublicChanges: true, hostedCredentials: false });
  await run("tests/integration-readiness/provisioning.integration.ts");
  await run("tests/integration-readiness/isolated.integration.ts");
  await run("tests/spes-persistence/isolated.integration.ts");
}
async function cleanup() {
  if (created) { const current = inspect(); assertFresh(current); if (current.State.Running) pod(["stop", "--time", "10", name]); pod(["rm", name]); }
  if (volumeCreated) { const v = JSON.parse(pod(["volume", "inspect", volume]))[0]; if (v.Labels.phase3a !== suffix || v.Labels.purpose !== "e-peso-phase3a") stop(); pod(["volume", "rm", volume]); }
  if (renamed) {
    const old = JSON.parse(pod(["inspect", preserved]))[0];
    if (old.Id !== originalId || old.State.Running || !old.Mounts.some((m: { Name?: string }) => m.Name === originalVolume)) stop();
    pod(["rename", preserved, name]);
    output({ cleanup: "passed", temporaryContainerAndVolumeRemoved: true, originalContainerRestoredStopped: true, originalVolumeUntouched: true });
  }
}
void main().catch(() => { output({ result: "blocked-or-failed", code: "DISPOSABLE_PHASE3A_STOPPED", hostedAccess: false }); process.exitCode = 1; })
  .finally(async () => { try { await cleanup(); } catch { output({ cleanup: "blocked", code: "SCOPED_CLEANUP_REQUIRES_REVIEW" }); process.exitCode = 1; } });

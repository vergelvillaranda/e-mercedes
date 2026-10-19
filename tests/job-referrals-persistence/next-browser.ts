import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { readFileSync, readdirSync, statSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { chromium, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import type postgres from "postgres";
import { jobReferralFormDefaults } from "../../src/features/job-referrals/form-validation";
import type { RecordFormValues } from "../../src/components/records/record-form-dialog";

const origin = "http://127.0.0.1:4326", route = origin + "/job-referrals";
const fixture = path.resolve("tests/tupad-persistence/next-fixture");
type Result = { ok: boolean; data?: { id: string; version: number }; error?: string };
type Counts = { records: number; audits: number };
type Dependencies = {
  database: string; runtime: string; password: string; ids: Record<string, string>; maintenance: ReturnType<typeof postgres>;
  scenario: (name: string, run: () => Promise<void>) => Promise<void>;
  check: (value: unknown) => asserts value;
  counts: () => Promise<Counts>;
};
const input = (changed: Record<string, string> = {}): { submissionId: string; values: RecordFormValues } => ({ submissionId: randomUUID(), values: { ...jobReferralFormDefaults(), applicantName: "Fictional compiled JobReferral job referral", ...changed } });

async function stop(child: ChildProcess | undefined) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const ended = once(child, "exit"); child.kill("SIGTERM");
  const force = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL"); }, 3000);
  await ended; clearTimeout(force);
}

/** Reuses the standalone TUPAD Next fixture, its webpack injection convention,
 * browser-generated action encoding and SQL-count verification. JobReferral retains
 * its own identity cookie, DB adapter, role/assignment rules and payloads.
 */
export async function runJobReferralNextActionBrowser(dependencies: Dependencies) {
  const { database, runtime, password, ids, maintenance, scenario, counts } = dependencies;
  const check: Dependencies["check"] = dependencies.check;
  let child: ChildProcess | undefined, browser: Browser | undefined, context: BrowserContext | undefined, page: Page | undefined, ready = false;
  const violations: string[] = [];
  let createTransport: { headers: Record<string, string>; body: string } | undefined;
  async function actor(key: string | null) {
    await context!.clearCookies();
    if (key) await context!.addCookies([{ name: "jr-fixture-user", value: ids[key], url: origin, httpOnly: true, sameSite: "Lax" }]);
  }
  function rejected(result: Result, category: string) {
    check(JSON.stringify(result) === JSON.stringify({ ok: false, error: category }));
  }
  async function unchanged(before: Counts) {
    const after = await counts(); check(after.records === before.records && after.audits === before.audits);
  }
  async function invoke(mode: "Create" | "Edit", payload: unknown): Promise<Result> {
    await page!.getByLabel("JobReferral action payload", { exact: true }).fill(JSON.stringify(payload));
    const sent = page!.waitForRequest(request => request.method() === "POST" && request.headers()["next-action"] !== undefined);
    await page!.getByRole("button", { name: `${mode} JobReferral through Server Action`, exact: true }).click();
    const request = await sent;
    if (mode === "Create") createTransport = { headers: request.headers(), body: request.postData() ?? "" };
    await expect(page!.getByLabel("JobReferral action result", { exact: true })).not.toHaveText("");
    return JSON.parse((await page!.getByLabel("JobReferral action result", { exact: true }).textContent())!);
  }
  function replayHeaders(originValue = origin) {
    check(createTransport && createTransport.body.length > 0);
    const headers: Record<string, string> = { origin: originValue };
    for (const name of ["next-action", "content-type", "accept", "next-router-state-tree"]) if (createTransport.headers[name]) headers[name] = createTransport.headers[name];
    return headers;
  }
  try {
    await scenario("compiled JobReferral preflight, guarded startup and real browser transport", async () => {
      check(!readdirSync(fixture).some(name => /^\.env(?:\.|$)/.test(name)));
      check(process.env.JOB_REFERRALS_ACTION_FIXTURE === undefined && process.env.TUPAD_ACTION_FIXTURE === undefined);
      const built = statSync(path.join(fixture, ".next/BUILD_ID")).mtimeMs;
      for (const name of readdirSync("src/features/job-referrals/persistence").filter(name => name.endsWith(".ts"))) check(statSync(path.resolve("src/features/job-referrals/persistence", name)).mtimeMs <= built);
      for (const name of ["next.config.mjs", "job-referrals-runtime.ts", "job-referrals-mock-auth.ts", "job-referrals-network-guard.cjs", "app/job-referrals/page.tsx", "app/job-referrals/job-referrals-action-controls.tsx"]) check(statSync(path.join(fixture, name)).mtimeMs <= built);
      for (const name of ["form-validation.ts", "demo-records.ts"]) check(statSync(path.resolve("src/features/job-referrals", name)).mtimeMs <= built);
      const compiled = readFileSync(path.join(fixture, ".next/server/app/job-referrals/page.js"), "utf8");
      check(compiled.includes("jr-fixture-user") && compiled.includes("JOB_REFERRALS_ISOLATED_DB_TARGET_REFUSED") && compiled.includes("job_referrals") && !compiled.includes("NEXT_PUBLIC_SUPABASE_URL"));
      await new Promise<void>((resolve, reject) => { const probe = net.createServer(); probe.once("error", reject); probe.listen({ host: "127.0.0.1", port: 4326, exclusive: true }, () => probe.close(error => error ? reject(error) : resolve())); });
      const env: NodeJS.ProcessEnv = { NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", TUPAD_ACTION_FIXTURE: "isolated-only", JOB_REFERRALS_ACTION_FIXTURE: "isolated-only",
        JOB_REFERRALS_FIXTURE_DATABASE: database, JOB_REFERRALS_FIXTURE_RUNTIME: runtime, JOB_REFERRALS_FIXTURE_PASSWORD: password };
      for (const key of ["PATH", "HOME", "USER", "LOGNAME", "LANG", "XDG_RUNTIME_DIR", "TMPDIR"]) if (process.env[key]) env[key] = process.env[key];
      child = spawn(process.execPath, ["--require", path.join(fixture, "job-referrals-network-guard.cjs"), path.resolve("node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", "4326"], { cwd: fixture, env, stdio: ["ignore", "pipe", "pipe"] });
      // Never forward raw server/driver output to reports or persistent artifacts.
      child.stdout!.on("data", () => {}); child.stderr!.on("data", () => {});
      let found = false;
      for (let attempt = 0; attempt < 100; attempt++) {
        if (child.exitCode !== null) break;
        try { const response = await fetch(route, { signal: AbortSignal.timeout(500) }); if (response.ok && (await response.text()).includes("Server egress guard: enabled")) { found = true; break; } } catch { /* Owned server startup only. */ }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      check(found && child.exitCode === null);
      browser = await chromium.launch({ channel: "chrome", headless: true, chromiumSandbox: true });
      context = await browser.newContext({ serviceWorkers: "block" }); context.setDefaultTimeout(10000);
      await context.route("**/*", route => { if (new URL(route.request().url()).origin !== origin) { violations.push("External browser request refused"); return route.abort(); } return route.continue(); });
      page = await context.newPage(); await page.goto(route);
      await expect(page.getByRole("heading", { name: /Isolated JobReferral.*mocked authentication/ })).toBeVisible();
      await expect(page.getByLabel("Blocked server egress attempts")).toHaveText("0"); ready = true;
    });
    if (!ready) throw new Error("COMPILED_JOB_REFERRALS_PREFLIGHT_FAILED");
    let created: { id: string; version: number };
    const first = input({ position: "000-CREATE-DEMO", employer: "Fictional compiled employer", dateIssued: "2026-02-15" });
    await scenario("compiled JobReferral POST rejects anonymous and malformed identity cookies", async () => {
      const before = await counts(); await actor(null); rejected(await invoke("Create", input()), "denied");
      await context!.addCookies([{ name: "jr-fixture-user", value: "malformed", url: origin }]); rejected(await invoke("Create", input()), "denied"); await unchanged(before);
    });
    await scenario("compiled STAFF Create persists exact fields and one actor-bound audit", async () => {
      await actor("STAFF"); const before = await counts(), result = await invoke("Create", first);
      check(result.ok && result.data); created = result.data;
      check(JSON.stringify(Object.keys(result.data).sort()) === '["id","version"]' && result.data.version === 1);
      const [record] = await maintenance`SELECT applicant_name,employer,date_issued,position,status,created_by,updated_by FROM app.job_referrals WHERE id=${created.id}`;
      check(record.applicant_name === first.values.applicantName && record.employer === first.values.employer && record.date_issued === first.values.dateIssued && record.position === "000-CREATE-DEMO" && record.status === "Issued" && record.created_by === ids.STAFF && record.updated_by === ids.STAFF);
      const [audit] = await maintenance`SELECT actor_user_id,metadata,old_values,new_values FROM app.audit_logs WHERE entity_id=${created.id} AND action='CREATE'`;
      check(audit.actor_user_id === ids.STAFF && audit.metadata.version === 1 && audit.metadata.source === "job_referrals_persistence" && audit.old_values === null && audit.new_values === null);
      const after = await counts(); check(after.records === before.records + 1 && after.audits === before.audits + 1);
    });
    await scenario("compiled ADMIN, ENCODER and SUPER_ADMIN retain permitted JobReferral Create", async () => {
      for (const key of ["ADMIN", "ENCODER", "SUPER_ADMIN"]) {
        await actor(key); const result = await invoke("Create", input()); check(result.ok && result.data);
        const [record] = await maintenance`SELECT created_by,employer,date_issued,position FROM app.job_referrals WHERE id=${result.data.id}`;
        check(record.created_by === ids[key] && record.employer === null && record.date_issued === null && record.position === null);
      }
    });
    await scenario("compiled VIEWER, DISABLED, unassigned and TUPAD-only identities cannot mutate JOB_REFERRALS", async () => {
      const before = await counts();
      for (const key of ["VIEWER", "DISABLED", "UNASSIGNED", "TUPAD_ONLY", "SPES_ONLY"]) {
        await actor(key); rejected(await invoke("Create", input()), "denied");
        rejected(await invoke("Edit", { id: created.id, expectedVersion: 1, values: input().values }), "denied");
      }
      await context!.clearCookies(); await context!.addCookies([{ name: "jr-fixture-user", value: randomUUID(), url: origin }]);
      rejected(await invoke("Create", input()), "denied"); await unchanged(before);
    });
    await scenario("compiled payload validation rejects malformed envelopes and unofficial statuses", async () => {
      await actor("STAFF"); const before = await counts();
      for (const payload of [null, [], "malformed", {}, { values: first.values }, { ...input(), values: {} }, input({ applicantName: "" }), input({ position: "x".repeat(241) }), input({ position: "a\u0001b" }), input({ employer: "x".repeat(241) }), input({ status: "Applied" }), input({ dateIssued: "2026-02-29" }), input({ dateIssued: "2026-01-01T00:00:00Z" })]) rejected(await invoke("Create", payload), "validation");
      rejected(await invoke("Edit", { id: created.id, values: first.values }), "validation");
      rejected(await invoke("Edit", { id: "../invalid", expectedVersion: 1, values: first.values }), "validation"); await unchanged(before);
    });
    await scenario("compiled actions reject forged actor, role, grants, provenance and technical fields", async () => {
      const before = await counts();
      for (const extra of [{ actorId: ids.SUPER_ADMIN }, { createdBy: ids.SUPER_ADMIN }, { role: "SUPER_ADMIN" }, { permissions: ["job_referrals.create"] }, { sourceFile: "FORGED" }, { version: 99 }]) {
        rejected(await invoke("Create", { ...input(), ...extra }), "validation");
        rejected(await invoke("Create", { ...input(), values: { ...first.values, ...extra } }), "validation");
        rejected(await invoke("Edit", { id: created.id, expectedVersion: 1, values: { ...first.values, ...extra } }), "validation");
      }
      await unchanged(before);
    });
    await scenario("compiled replay protection preserves separate same-name applications", async () => {
      const before = await counts(); rejected(await invoke("Create", first), "duplicate"); await unchanged(before);
      const separate = await invoke("Create", { ...first, submissionId: randomUUID() }); check(separate.ok && separate.data?.id !== created.id);
      const after = await counts(); check(after.records === before.records + 1 && after.audits === before.audits + 1);
    });
    await scenario("compiled Edit preserves position text, actor attribution and optimistic version", async () => {
      await actor("ENCODER"); const before = await counts();
      const result = await invoke("Edit", { id: created.id, expectedVersion: 1, values: input({ position: "+63-DEMO ext 00", status: "Not Hired" }).values });
      check(result.ok && result.data?.version === 2 && Object.keys(result.data).sort().join(",") === "id,version");
      const [record] = await maintenance`SELECT created_by,updated_by,position,status,version FROM app.job_referrals WHERE id=${created.id}`;
      check(record.created_by === ids.STAFF && record.updated_by === ids.ENCODER && record.position === "+63-DEMO ext 00" && record.status === "Not Hired" && record.version === 2);
      const [audit] = await maintenance`SELECT actor_user_id,metadata FROM app.audit_logs WHERE entity_id=${created.id} AND action='UPDATE'`;
      check(audit.actor_user_id === ids.ENCODER && audit.metadata.version === 2);
      const after = await counts(); check(after.records === before.records && after.audits === before.audits + 1);
    });
    await scenario("compiled stale edits and nonexistent identifiers return safe categories", async () => {
      const before = await counts(); rejected(await invoke("Edit", { id: created.id, expectedVersion: 1, values: first.values }), "conflict");
      rejected(await invoke("Edit", { id: randomUUID(), expectedVersion: 1, values: first.values }), "not_found"); await unchanged(before);
    });
    await scenario("compiled SUPER_ADMIN never bypasses revoked actual JobReferral grants", async () => {
      await actor("SUPER_ADMIN");
      for (const key of ["job_referrals.view", "job_referrals.create", "job_referrals.update"]) {
        const before = await counts();
        const [grant] = await maintenance`SELECT r.id AS role_id,p.id AS permission_id FROM app.roles r CROSS JOIN app.permissions p WHERE r.key='SUPER_ADMIN' AND p.key=${key}`;
        await maintenance`DELETE FROM app.role_permissions WHERE role_id=${grant.role_id} AND permission_id=${grant.permission_id}`;
        try {
          if (key !== "job_referrals.update") rejected(await invoke("Create", input()), "denied");
          if (key !== "job_referrals.create") rejected(await invoke("Edit", { id: created.id, expectedVersion: 2, values: first.values }), "denied");
          await unchanged(before);
        } finally { await maintenance`INSERT INTO app.role_permissions(role_id,permission_id) VALUES (${grant.role_id},${grant.permission_id})`; }
      }
    });
    await scenario("compiled actions recheck profile disabling and program assignment changes", async () => {
      await actor("STAFF"); const before = await counts();
      await maintenance`UPDATE app.profiles SET account_status='DISABLED' WHERE id=${ids.STAFF}`;
      try { rejected(await invoke("Create", input()), "denied"); } finally { await maintenance`UPDATE app.profiles SET account_status='ACTIVE' WHERE id=${ids.STAFF}`; }
      await maintenance`DELETE FROM app.user_program_assignments WHERE user_id=${ids.STAFF} AND program_key='JOB_REFERRALS'`;
      try { rejected(await invoke("Create", input()), "denied"); } finally { await maintenance`INSERT INTO app.user_program_assignments(user_id,program_key) VALUES (${ids.STAFF},'JOB_REFERRALS')`; }
      await unchanged(before);
    });
    await scenario("compiled audit permission failure atomically rolls back Create and Edit", async () => {
      const before = await counts(); await maintenance.unsafe(`REVOKE INSERT (id) ON app.audit_logs FROM ${runtime}`);
      try {
        rejected(await invoke("Create", input()), "unavailable"); rejected(await invoke("Edit", { id: created.id, expectedVersion: 2, values: first.values }), "unavailable"); await unchanged(before);
        const [record] = await maintenance`SELECT version,position FROM app.job_referrals WHERE id=${created.id}`; check(record.version === 2 && record.position === "+63-DEMO ext 00");
      } finally { await maintenance.unsafe(`GRANT INSERT (id) ON app.audit_logs TO ${runtime}`); }
    });
    await scenario("compiled unexpected SQL diagnostics are sanitized and both writes roll back", async () => {
      const before = await counts();
      await maintenance.unsafe("CREATE FUNCTION app.jr_next_canary() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_SECRET_NEXT_CANARY'; END; $$; REVOKE ALL ON FUNCTION app.jr_next_canary() FROM PUBLIC; CREATE TRIGGER jr_next_canary BEFORE INSERT ON app.audit_logs FOR EACH ROW EXECUTE FUNCTION app.jr_next_canary()");
      try {
        rejected(await invoke("Create", input()), "unavailable"); rejected(await invoke("Edit", { id: created.id, expectedVersion: 2, values: first.values }), "unavailable"); await unchanged(before);
        const [record] = await maintenance`SELECT version FROM app.job_referrals WHERE id=${created.id}`; check(record.version === 2);
      } finally { await maintenance.unsafe("DROP TRIGGER jr_next_canary ON app.audit_logs; DROP FUNCTION app.jr_next_canary()"); }
    });
    await scenario("compiled Next rejects cross-origin and damaged action POST bodies", async () => {
      await actor("STAFF"); check((await invoke("Create", input())).ok); const before = await counts();
      const response = await context!.request.post(route, { headers: replayHeaders("https://untrusted.example.invalid"), data: createTransport!.body, maxRedirects: 0 });
      check(response.status() >= 400); await unchanged(before);
      const malformed = await context!.request.post(route, { headers: replayHeaders(), data: "[BROKEN_ACTION_ENCODING", maxRedirects: 0 });
      check(malformed.status() >= 400); await unchanged(before);
    });
    await scenario("compiled JobReferral identity cookie cannot be substituted by another module cookie", async () => {
      await context!.clearCookies(); await context!.addCookies([{ name: "tp-fixture-user", value: ids.STAFF, url: origin }]);
      const before = await counts(); rejected(await invoke("Create", input()), "denied"); await unchanged(before);
    });
    await scenario("compiled optional link enforces both module scopes and preserves applicant independence", async () => {
      const [seeker] = await maintenance`SELECT id FROM app.job_seekers LIMIT 1`;
      const before = await counts(); await actor("STAFF");
      for (const jobSeekerId of [seeker.id, randomUUID()]) rejected(await invoke("Create", { ...input(), jobSeekerId }), "denied");
      await actor("SEEKERS_ONLY"); rejected(await invoke("Create", { ...input(), jobSeekerId: seeker.id }), "denied"); await unchanged(before);
      await actor("LINKED_STAFF");
      rejected(await invoke("Create", { ...input(), jobSeekerId: "invalid" }), "validation");
      rejected(await invoke("Create", { ...input(), jobSeekerId: randomUUID() }), "denied");
      const result = await invoke("Create", { ...input({ applicantName: "Fictional independent compiled applicant", status: "Hired" }), jobSeekerId: seeker.id }); check(result.ok && result.data);
      const [row] = await maintenance`SELECT job_seeker_id,applicant_name FROM app.job_referrals WHERE id=${result.data.id}`;
      check(row.job_seeker_id === seeker.id && row.applicant_name === "Fictional independent compiled applicant");
      check(Object.keys(result.data).sort().join(",") === "id,version");
      await actor("STAFF"); const unchangedBefore = await counts();
      rejected(await invoke("Edit", { id: result.data.id, expectedVersion: 1, values: input().values, jobSeekerId: null }), "denied"); await unchanged(unchangedBefore);
      await actor("LINKED_STAFF"); const edited = await invoke("Edit", { id: result.data.id, expectedVersion: 1, values: input({ status: "Not Hired" }).values }); check(edited.ok && edited.data?.version === 2);
      const [preserved] = await maintenance`SELECT job_seeker_id FROM app.job_referrals WHERE id=${result.data.id}`; check(preserved.job_seeker_id === seeker.id);
      const cleared = await invoke("Edit", { id: result.data.id, expectedVersion: 2, values: input().values, jobSeekerId: null }); check(cleared.ok && cleared.data?.version === 3);
      const [empty] = await maintenance`SELECT job_seeker_id FROM app.job_referrals WHERE id=${result.data.id}`; check(empty.job_seeker_id === null);
      const [unmodified] = await maintenance`SELECT status,version,full_name FROM app.job_seekers WHERE id=${seeker.id}`; check(unmodified.status === "Registered" && unmodified.version === 1 && unmodified.full_name === "Fictional private seeker canary");
    });
    await scenario("compiled linked insertion audit failure rolls back and revoked seeker grant denies SUPER_ADMIN", async () => {
      const [seeker] = await maintenance`SELECT id FROM app.job_seekers LIMIT 1`;
      await actor("LINKED_STAFF"); const before = await counts();
      await maintenance.unsafe(`REVOKE INSERT (id) ON app.audit_logs FROM ${runtime}`);
      try { rejected(await invoke("Create", { ...input(), jobSeekerId: seeker.id }), "unavailable"); await unchanged(before); }
      finally { await maintenance.unsafe(`GRANT INSERT (id) ON app.audit_logs TO ${runtime}`); }
      const [grant] = await maintenance`SELECT rp.role_id,rp.permission_id FROM app.role_permissions rp JOIN app.roles r ON r.id=rp.role_id JOIN app.permissions p ON p.id=rp.permission_id WHERE r.key='SUPER_ADMIN' AND p.key='job_seekers.view'`;
      await maintenance`DELETE FROM app.role_permissions WHERE role_id=${grant.role_id} AND permission_id=${grant.permission_id}`;
      try { await actor("SUPER_ADMIN"); rejected(await invoke("Create", { ...input(), jobSeekerId: seeker.id }), "denied"); await unchanged(before); }
      finally { await maintenance`INSERT INTO app.role_permissions(role_id,permission_id) VALUES (${grant.role_id},${grant.permission_id})`; }
    });
    await scenario("compiled assets and execution disclose no credentials or external connections", async () => {
      function inspect(directory: string) {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
          const filename = path.join(directory, entry.name);
          if (entry.isDirectory()) inspect(filename);
          else if (entry.name.endsWith(".js")) {
            const source = readFileSync(filename, "utf8");
            check(!source.includes(password) && !source.includes("JOB_REFERRALS_FIXTURE_PASSWORD") && !source.includes("JOB_REFERRALS_ISOLATED_DB_TARGET_REFUSED") && !source.includes("e_peso_lp_9ktimlx0"));
          }
        }
      }
      inspect(path.join(fixture, ".next/static/chunks")); check(violations.length === 0);
      await page!.reload(); await expect(page!.getByLabel("Blocked server egress attempts")).toHaveText("0");
      check(child?.exitCode === null);
    });
  } finally {
    try { await context?.close(); }
    finally { try { await browser?.close(); } finally { await stop(child); } }
  }
}

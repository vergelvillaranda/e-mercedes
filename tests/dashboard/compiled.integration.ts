/** Explicit opt-in compiled presentation smoke test. No database or real Auth. */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import { presentationFingerprint } from "./presentation-fingerprint.mjs";
import { runUiAcceptance } from "../ui/compiled-acceptance";
import { runAnalyticsAcceptance } from "../ui/analytics-acceptance";
import { runThemeAcceptance } from "../ui/theme-acceptance";
import { runGlassAcceptance } from "../ui/glass-acceptance";
import { runReferenceAcceptance } from "../ui/reference-acceptance";
import { runSettingsAcceptance } from "../ui/settings-acceptance";
import { profileSidebar } from "../ui/sidebar-performance";
import { runTupadImportAcceptance } from "../ui/tupad-import-acceptance";
import { checkOperatorSources } from "../tupad-import/source-check";
import { runTupadManagementAcceptance } from "../ui/tupad-management-acceptance";
import { runTupadWizardAcceptance } from "../ui/tupad-wizard-acceptance";
import { runNavigationAcceptance } from "../ui/navigation-acceptance";
import { runTupadWorkflowAcceptance } from "../ui/tupad-workflow-acceptance";
import { runTupadFilterLayoutAcceptance } from "../ui/tupad-filter-layout-acceptance";
import { runShellAcceptance } from "../ui/shell-acceptance";

const fixture = path.resolve("tests/tupad-persistence/next-fixture"), origin = "http://127.0.0.1:4330";
let child: ChildProcess | undefined;
async function captureSyntheticImport(page:import("@playwright/test").Page){
  const names=await page.getByRole("table").locator("tbody tr td:first-child").allTextContents();
  assert.ok(names.length>0&&names.every(name=>name.startsWith("Fictional")),"SYNTHETIC_ONLY_SCREENSHOT_GATE");
  mkdirSync(".r03-artifacts/tupad-import",{recursive:true});
  await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:".r03-artifacts/tupad-import/desktop-synthetic.png",animations:"disabled"});
  await page.setViewportSize({width:390,height:900});await page.screenshot({path:".r03-artifacts/tupad-import/mobile-synthetic.png",animations:"disabled"});
}
async function stop() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const ended = once(child, "exit"); child.kill("SIGTERM");
  const force = setTimeout(() => { if (child?.exitCode === null && child.signalCode === null) child.kill("SIGKILL"); }, 3000);
  await ended; clearTimeout(force);
}
async function main() {
  const invocation = process.argv.slice(2).join(" ");
  assert.ok(["--isolated-dashboard", "--isolated-dashboard --glass-only", "--isolated-dashboard --reference-only", "--isolated-dashboard --settings-only", "--isolated-dashboard --sidebar-profile", "--isolated-dashboard --tupad-import-only", "--isolated-dashboard --tupad-management-only", "--isolated-dashboard --tupad-forms-only", "--isolated-dashboard --tupad-workflow-only", "--isolated-dashboard --tupad-filters-only", "--isolated-dashboard --navigation-baseline", "--isolated-dashboard --navigation-only", "--isolated-dashboard --operator-source-preview-only", "--isolated-dashboard --shell-baseline", "--isolated-dashboard --shell-only"].includes(invocation));
  assert.equal(path.resolve("."), "/home/vergelvillaranda/e-peso-mercedes");
  assert.ok(!readdirSync(fixture).some(name => /^\.env(?:\.|$)/.test(name)));
  const sourceFingerprint=presentationFingerprint(path.resolve("."));
  const entry = path.join(fixture, ".next/server/app/dashboard-preview/page.js");
  const compiled = readFileSync(entry, "utf8");
  // The canonical /dashboard fixture shares its component with /dashboard-preview.
  // Webpack moves that module into a traced server chunk. Verify the opt-in in
  // the entry's own compiled dependency graph, never unrelated server output.
  const trace = JSON.parse(readFileSync(entry + ".nft.json", "utf8")) as { files: string[] };
  const components = [compiled, ...trace.files.filter(file => /^\.\.\/\.\.\/chunks\/\d+\.js$/.test(file)).map(file => readFileSync(path.resolve(path.dirname(entry), file), "utf8"))];
  assert.ok(!compiled.includes("NEXT_PUBLIC_SUPABASE_URL"));
  assert.ok(components.some(source => source.includes("ISOLATED_DASHBOARD_OPT_IN_REQUIRED") && !source.includes("NEXT_PUBLIC_SUPABASE_URL")));
  await new Promise<void>((resolve, reject) => { const probe = net.createServer(); probe.once("error", reject); probe.listen({ host: "127.0.0.1", port: 4330, exclusive: true }, () => probe.close(error => error ? reject(error) : resolve())); });
  const env: NodeJS.ProcessEnv = { NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", TUPAD_ACTION_FIXTURE: "isolated-only", ARTA_ACTION_FIXTURE: "isolated-only" };
  for (const key of ["PATH", "HOME", "USER", "LOGNAME", "LANG", "XDG_RUNTIME_DIR", "TMPDIR"]) if (process.env[key]) env[key] = process.env[key];
  // No ambient credential/config propagation; preload blocks outbound network.
  child = spawn(process.execPath, ["--require", path.join(fixture, "arta-network-guard.cjs"), path.resolve("node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", "4330"], { cwd: fixture, env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout!.on("data", () => {}); child.stderr!.on("data", () => {});
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) break;
    try { if ((await fetch(origin + "/dashboard-preview", { signal: AbortSignal.timeout(500) })).ok) { ready = true; break; } } catch { /* Owned fixture startup only. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready);
  // Check the fingerprint embedded by this fixture's webpack build, not file
  // dates or a runtime re-read that could falsely certify stale compiled code.
  const builtHtml=await(await fetch(origin+"/dashboard-preview")).text();
  assert.ok(builtHtml.includes(`name="isolated-source-fingerprint" content="${sourceFingerprint}"`),"ISOLATED_SOURCE_FINGERPRINT_MISMATCH");
  const browser = await chromium.launch({ channel: "chrome", headless: true, chromiumSandbox: true });
  const context = await browser.newContext({ serviceWorkers: "block" });
  context.setDefaultTimeout(10_000);
  let passed = 0; const failures: string[] = [], external: string[] = [], runtimeErrors: string[] = [];
  try {
    await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : (external.push("external request refused"), route.abort()));
    const page = await context.newPage(); page.on("pageerror", error => runtimeErrors.push(["TypeError", "ReferenceError", "RangeError", "SyntaxError", "Error"].includes(error.name) ? error.name : "RuntimeError"));
    async function scenario(name: string, run: () => Promise<void>) {
      try { await run(); passed++; process.stdout.write(JSON.stringify({ scenario: name, result: "passed" }) + "\n"); }
      catch { failures.push(name); process.stdout.write(JSON.stringify({ scenario: name, result: "failed" }) + "\n"); }
    }
    if(invocation.endsWith(" --shell-baseline") || invocation.endsWith(" --shell-only")){
      await runShellAcceptance(page,origin,scenario,invocation.endsWith(" --shell-baseline"));
      await scenario("shell has no runtime exceptions or external requests",async()=>{assert.deepEqual(runtimeErrors,[]);assert.deepEqual(external,[]);});
      process.stdout.write(JSON.stringify({compiledShell:true,authentication:"mocked",databaseAccess:false,hostedAccess:false,passed,failed:failures.length})+"\n");if(failures.length)process.exitCode=1;return;
    }
    if(invocation.endsWith(" --tupad-filters-only")){
      await runTupadFilterLayoutAcceptance(page,origin,scenario);
      await scenario("filter layout has no runtime exceptions or external requests",async()=>{assert.deepEqual(runtimeErrors,[]);assert.deepEqual(external,[]);});
      process.stdout.write(JSON.stringify({compiledTupadFilters:true,authentication:"mocked",databaseAccess:false,hostedAccess:false,passed,failed:failures.length})+"\n");if(failures.length)process.exitCode=1;return;
    }
    if(invocation.endsWith(" --tupad-workflow-only")){
      await runTupadWorkflowAcceptance(page,origin,scenario);
      await scenario("workflow has no runtime exceptions or external requests",async()=>{assert.deepEqual(runtimeErrors,[]);assert.deepEqual(external,[]);});
      process.stdout.write(JSON.stringify({compiledTupadWorkflow:true,authentication:"mocked",databaseAccess:false,hostedAccess:false,passed,failed:failures.length})+"\n");if(failures.length)process.exitCode=1;return;
    }
    if(invocation.endsWith(" --navigation-only")){
      await runNavigationAcceptance(page,origin,scenario);
      await scenario("navigation has no runtime exceptions or external requests",async()=>{assert.deepEqual(runtimeErrors,[]);assert.deepEqual(external,[]);});
      process.stdout.write(JSON.stringify({compiledNavigation:true,authentication:"mocked",databaseAccess:false,hostedAccess:false,passed,failed:failures.length})+"\n");if(failures.length)process.exitCode=1;return;
    }
    if(invocation.endsWith(" --navigation-baseline")){
      page.on("pageerror",error=>{const react=error.message.match(/Minified React error #(\d+)/);process.stdout.write(JSON.stringify({navigationRuntimeDiagnostic:{route:new URL(page.url()).pathname,category:react?`React ${react[1]}`:error.name,chunkFrames:error.stack?.match(/\/_next\/static\/chunks\/[^\s)]+/g)?.slice(0,2)}})+"\n");});
      // Warm, same-machine compiled measurements. These document visits also
      // cover fixture routes without a canonical sidebar entry; they are NOT
      // presented as hosted authentication latency or client-transition times.
      // /spes is the separately port-locked SQL/action fixture, NOT a page
      // benchmark. /ui-preview renders the real synthetic SPES workspace.
      const routes=["/dashboard","/programs/tupad/beneficiaries","/programs/tupad/applicants","/ui-preview","/reports-preview","/administration/settings"];
      for(const route of routes){
        const samples:number[]=[];
        for(let iteration=0;iteration<6;iteration++){
          const heading=route==="/dashboard"?"Dashboard":route.endsWith("/beneficiaries")?"TUPAD Beneficiaries":route.endsWith("/applicants")?"TUPAD Applicants":route==="/ui-preview"?"SPES Applications":route==="/reports-preview"?"Reports and Export":"Application Settings";
          const start=performance.now();const response=await page.goto(origin+route,{waitUntil:"load"});assert.ok(response?.ok(),"NAVIGATION_PROFILE_REQUIRES_SUCCESSFUL_PAGE");await page.getByRole("heading",{name:heading,exact:true}).waitFor();
          if(iteration)samples.push(Math.round(performance.now()-start));
        }
        samples.sort((a,b)=>a-b);
        process.stdout.write(JSON.stringify({navigationProfile:{route,kind:"warm document to heading",samplesMs:samples,medianMs:samples[2],slowerMs:samples[4]},authentication:"mocked",hostedAccess:false})+"\n");
      }
      for(const route of ["/programs/tupad/beneficiaries","/programs/tupad/applicants","/administration/settings"]){
        const samples:number[]=[];
        for(let iteration=0;iteration<5;iteration++){
          await page.goto(origin+"/dashboard");await page.locator(".desktop-sidebar").waitFor();
          if(route.startsWith("/programs/tupad/"))await page.locator(".desktop-sidebar").getByRole("button",{name:"TUPAD Management",exact:true}).click();
          const link=page.locator(`.desktop-sidebar a[href="${route}"]`).first();
          const start=performance.now();await link.click();await page.waitForURL(origin+route);await page.locator("h1").first().waitFor();
          samples.push(Math.round(performance.now()-start));
        }
        samples.sort((a,b)=>a-b);
        process.stdout.write(JSON.stringify({navigationProfile:{route,kind:"sidebar client transition to heading",samplesMs:samples,medianMs:samples[2],slowerMs:samples[4]},authentication:"mocked",hostedAccess:false})+"\n");
      }
      await page.goto(origin+"/navigation-preview");
      const branch=page.locator(".desktop-sidebar").getByRole("button",{name:"TUPAD Management",exact:true});
      await branch.click();await branch.evaluate(node=>node.setAttribute("data-mount-probe","retained"));
      await page.getByRole("link",{name:"Open synthetic destination",exact:true}).click();await page.getByRole("heading",{name:"Synthetic navigation destination",exact:true}).waitFor();
      process.stdout.write(JSON.stringify({navigationProfile:{branchRemounted:await branch.getAttribute("data-mount-probe")!=="retained",expandedBranchRetained:await branch.getAttribute("aria-expanded")==="true"},sourceFresh:true})+"\n");
      await page.goto(origin+"/search-preview");await expect(page.getByRole("heading",{name:"Global Search / Search Reports",exact:true})).toBeVisible();
      await page.evaluate(()=>Reflect.set(window,"__navigationProbe",true));
      let documents=0;page.on("request",request=>{if(request.isNavigationRequest()&&request.frame()===page.mainFrame()&&request.resourceType()==="document")documents++;});
      await page.getByRole("link",{name:"Open global search",exact:true}).click();await expect(page).toHaveURL(origin+"/search");
      await expect(page.getByRole("heading",{name:"Global Search / Search Reports",exact:true})).toBeVisible();
      process.stdout.write(JSON.stringify({navigationDiagnostics:{runtimeErrorCategories:runtimeErrors,blockedExternalRequests:external.length},sourceFresh:true})+"\n");
      assert.deepEqual(runtimeErrors,[]);assert.deepEqual(external,[]);
      process.stdout.write(JSON.stringify({navigationMeasurement:{searchDocumentNavigations:documents,documentStateRetained:await page.evaluate(()=>Reflect.get(window,"__navigationProbe")===true)},authentication:"mocked",databaseAccess:false,hostedAccess:false})+"\n");return;
    }
    if(invocation.endsWith(" --operator-source-preview-only")){
      await checkOperatorSources(page,origin);assert.deepEqual(runtimeErrors,[]);assert.deepEqual(external,[]);
      process.stdout.write(JSON.stringify({operatorPreviewChecks:3,accepted:false,databaseAccess:false,hostedRequests:false,artifactsCreated:false})+"\n");return;
    }
    if(invocation.endsWith(" --tupad-forms-only")){
      await runTupadWizardAcceptance(page,origin,scenario);
      await scenario("wizard compiled pages have no runtime exceptions or external requests",async()=>{assert.deepEqual(runtimeErrors,[]);assert.deepEqual(external,[]);});
      process.stdout.write(JSON.stringify({compiledTupadWizard:true,authentication:"mocked",databaseAccess:false,hostedAccess:false,passed,failed:failures.length})+"\n");
      if(failures.length)process.exitCode=1;return;
    }
    if(invocation.endsWith(" --tupad-management-only")){
      await runTupadManagementAcceptance(page,origin,scenario);
      await scenario("T3 compiled pages have no runtime exceptions or external requests",async()=>{assert.deepEqual(runtimeErrors,[]);assert.deepEqual(external,[]);});
      process.stdout.write(JSON.stringify({compiledTupadManagement:true,authentication:"mocked",databaseAccess:false,hostedAccess:false,passed,failed:failures.length})+"\n");
      if(failures.length)process.exitCode=1;return;
    }
    if(invocation.endsWith(" --tupad-import-only")){
      await runTupadImportAcceptance(page,origin,scenario);
      // This branch has only generated fictional inputs. Operator-source mode
      // returns above and can never reach these screenshot calls.
      await captureSyntheticImport(page);
      await scenario("compiled TUPAD import has no runtime errors or external requests",async()=>{assert.deepEqual(runtimeErrors,[]);assert.deepEqual(external,[]);});
      process.stdout.write(JSON.stringify({compiledTupadImport:true,authentication:"mocked",databaseAccess:false,liveSupabaseAccess:false,passed,failed:failures.length})+"\n");
      if(failures.length)process.exitCode=1;return;
    }
    if (invocation.endsWith(" --sidebar-profile")) {
      await profileSidebar(page,origin);
      assert.deepEqual(runtimeErrors,[]); assert.deepEqual(external,[]);
      process.stdout.write(JSON.stringify({sidebarProfileCompleted:true,authentication:"mocked",databaseAccess:false,liveSupabaseAccess:false})+"\n");
      return;
    }
    if (invocation.endsWith(" --settings-only")) {
      await runSettingsAcceptance(page, origin, scenario);
      await scenario("compiled Settings has no runtime exceptions or external requests", async () => { assert.deepEqual(runtimeErrors, []); assert.deepEqual(external, []); });
      process.stdout.write(JSON.stringify({ compiledPresentation: true, authentication: "mocked", databaseAccess: false, liveSupabaseAccess: false, passed, failed: failures.length }) + "\n");
      if (failures.length) process.exitCode = 1;
      return;
    }
    if (invocation.endsWith(" --reference-only")) {
      await runReferenceAcceptance(page, origin, scenario);
      await scenario("compiled visual acceptance has no runtime exceptions or external requests", async () => { assert.deepEqual(runtimeErrors, []); assert.deepEqual(external, []); });
      process.stdout.write(JSON.stringify({ compiledPresentation: true, authentication: "mocked", databaseAccess: false, liveSupabaseAccess: false, passed, failed: failures.length }) + "\n");
      if (failures.length) process.exitCode = 1;
      return;
    }
    if (invocation.endsWith(" --glass-only")) {
      await runGlassAcceptance(page, origin, scenario);
      await scenario("compiled visual acceptance has no runtime exceptions or external requests", async () => { assert.deepEqual(runtimeErrors, []); assert.deepEqual(external, []); });
      process.stdout.write(JSON.stringify({ compiledPresentation: true, authentication: "mocked", databaseAccess: false, liveSupabaseAccess: false, passed, failed: failures.length }) + "\n");
      if (failures.length) process.exitCode = 1;
      return;
    }
    await scenario("compiled dashboard SSR and hydration preserve unavailable metric states", async () => {
      await page.goto(origin + "/dashboard-preview"); await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
      await expect(page.getByText("Server egress guard: enabled", { exact: true })).toBeVisible();
      await expect(page.getByRole("region", { name: "Core program statistics" }).getByText("Data unavailable", { exact: true })).toHaveCount(6);
    });
    await scenario("compiled synthetic charts render and accessible data table opens", async () => {
      await page.goto(origin + "/dashboard-preview?mode=demonstration");
      await expect(page.locator(".dashboard-chart").first()).toHaveCSS("height", "200px");
      await expect(page.locator('[data-chart-kind]')).toHaveCount(9);
      await page.getByText("Source coverage & program directory", { exact: true }).click();
      await page.getByText("View recorded monthly activity data", { exact: true }).click();
      await expect(page.getByRole("table", { name: /Recorded monthly activity · synthetic/ })).toBeVisible();
    });
    await scenario("compiled server projection restricts program DTOs before hydration", async () => {
      await page.goto(origin + "/dashboard-preview?mode=demonstration&scope=tupad");
      await page.getByText("View authorized program comparison data", { exact: true }).click();
      const table = page.getByRole("table", { name: /Authorized program comparison · synthetic/ }); await expect(table.getByRole("row")).toHaveCount(2);
      await expect(table).toContainText("TUPAD"); await expect(table).not.toContainText("SPES");
      await expect(page.getByRole("list", { name: "Recent activity, newest first" })).toHaveCount(0);
    });
    await scenario("compiled unassigned fixture cannot display program charts", async () => {
      await page.goto(origin + "/dashboard-preview?mode=demonstration&scope=none");
      await expect(page.locator(".recharts-wrapper")).toHaveCount(0);
      await page.getByText("Office KPI definitions & unavailable sources", { exact: true }).click();
      await expect(page.getByRole("region", { name: "Core program statistics" }).getByRole("heading", { level: 3 })).toHaveCount(1);
    });
    await scenario("compiled calendar is interactive without any persistence", async () => {
      await page.goto(origin + "/dashboard-preview?mode=demonstration");
      await page.getByText("Calendar, LMI & program explorer", { exact: true }).click();
      await page.getByRole("button", { name: "Go to the Next Month" }).click(); await expect(page.getByText("November 2026", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Reporting month", exact: true }).click();
      await expect(page.getByRole("list", { name: "Activities in displayed month" }).getByRole("listitem")).toHaveCount(5);
    });
    await scenario("compiled PDF remains unavailable; no external requests or runtime errors", async () => {
      await expect(page.getByRole("button", { name: "Download PDF", exact: true })).toBeDisabled();
      assert.deepEqual(external, []); assert.deepEqual(runtimeErrors, []);
    });
    await scenario("compiled PDF lazy renderer handles loading, unavailable response and retry safely", async () => {
      let checkpoint = "navigation";
      let release!: () => void;
      const held = new Promise<void>(resolve => { release = resolve; });
      await page.route(origin + "/dashboard/lmi", async route => {
        await held;
        await route.fulfill({ status: 404, contentType: "application/json", body: '{"error":"Synthetic unavailable document"}' });
      });
      try {
        await page.goto(origin + "/dashboard-preview?pdf=failure");
        checkpoint = "loading";
        await expect(page.getByText("Loading protected PDF…", { exact: true })).toBeVisible();
        release();
        checkpoint = "safe-error";
        await expect(page.getByRole("alert").filter({ hasText: "The PDF could not be displayed." })).toBeVisible();
        await expect(page.getByRole("button", { name: "Download PDF", exact: true })).toBeDisabled();
        await page.getByRole("button", { name: "Retry PDF", exact: true }).click();
        checkpoint = "retry";
        await expect(page.getByRole("alert").filter({ hasText: "The PDF could not be displayed." })).toBeVisible();
        checkpoint = "runtime-safety"; assert.deepEqual(external, []); assert.deepEqual(runtimeErrors, []);
      } catch (error) {
        process.stdout.write(JSON.stringify({ pdfFailureStage: checkpoint, runtimeErrorCategories: runtimeErrors, loadingViewer: await page.getByText("Loading PDF viewer…", {exact:true}).count(), loadingPdf: await page.getByText("Loading protected PDF…", {exact:true}).count(), alertCount: await page.getByRole("alert").count(), safePdfErrorCount: await page.getByRole("alert").filter({hasText:"The PDF could not be displayed."}).count() }) + "\n");
        throw error;
      } finally { release(); await page.unroute(origin + "/dashboard/lmi"); }
    });
    await scenario("compiled calendar creates, edits and reads fictional event details", async () => {
      await page.goto(origin + "/calendar-preview");
      await expect(page.getByText("Server egress guard: enabled", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Create Event (demo)", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel(/^Title/).fill("Fictional compiled event"); await dialog.getByLabel(/^Event Date/).fill("2026-10-03");
      await dialog.getByRole("button", { name: "Save record", exact: true }).click();
      await page.getByRole("button", { name: "Edit event Fictional compiled event", exact: true }).click();
      await dialog.getByLabel(/^Event Time/).fill("14:30"); await dialog.getByRole("button", { name: "Save record", exact: true }).click();
      await page.getByRole("button", { name: "View event Fictional compiled event", exact: true }).click();
      await expect(dialog.getByText("2026-10-03", { exact: true })).toBeVisible(); await expect(dialog.getByText("14:30", { exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
    });
    await scenario("compiled calendar removal is confirmed and recoverable without persistence", async () => {
      await page.getByRole("button", { name: "Remove event Fictional compiled event", exact: true }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Remove from demonstration", exact: true }).click();
      await expect(page.getByRole("button", { name: "View event Fictional compiled event", exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "Recover event Fictional compiled event", exact: true }).click();
      await expect(page.getByRole("button", { name: "View event Fictional compiled event", exact: true })).toBeVisible();
      await page.reload(); await expect(page.getByRole("button", { name: "View event Fictional compiled event", exact: true })).toHaveCount(0);
    });
    await scenario("compiled read-only calendar uses actual permission projection", async () => {
      await page.goto(origin + "/calendar-preview?scope=readonly");
      await expect(page.getByRole("list", { name: "Activities in displayed month" }).getByRole("listitem")).toHaveCount(6);
      await expect(page.getByRole("button", { name: "Create Event (demo)", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Edit event / })).toHaveCount(0);
    });
    await scenario("compiled calendar mobile keyboard navigation preserves focus and isolation", async () => {
      await page.setViewportSize({ width: 375, height: 900 }); await page.goto(origin + "/calendar-preview");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const next = page.getByRole("button", { name: "Go to the Next Month" }); await next.focus(); await page.keyboard.press("Enter");
      await expect(page.getByText("November 2026", { exact: true })).toBeVisible(); await expect(next).toBeFocused();
      assert.deepEqual(external, []); assert.deepEqual(runtimeErrors, []);
    });
    await scenario("compiled search SSR sends module metadata but no record corpus",async()=>{
      await page.setViewportSize({width:1440,height:900});await page.goto(origin+"/search-preview");
      await expect(page.getByText("Server egress guard: enabled",{exact:true})).toBeVisible();
      await expect(page.getByRole("heading",{name:"Start a search",exact:true})).toBeVisible();
      await expect(page.getByText("Demonstration Beneficiary 01",{exact:true})).toHaveCount(0);
    });
    await scenario("compiled search POST has genuine Next transport, bounded results and private headers",async()=>{
      const response=await page.request.post(origin+"/search/query",{headers:{Origin:origin},data:{query:"demonstration",pageSize:50}});
      assert.equal(response.status(),200);const value=await response.json();assert.equal(value.total,240);assert.equal(value.results.length,50);
      assert.equal(response.headers()["cache-control"],"private, no-store");
      assert.doesNotMatch(JSON.stringify(value),/contact|sourceFile|birthdate|00000000-|demo-tupad-/);
    });
    await scenario("compiled query rechecks assignment and actual permission boundaries",async()=>{
      const call=(scope:string,data:unknown)=>page.request.post(origin+"/search/query",{headers:{Origin:origin,"x-search-fixture-scope":scope},data});
      const assigned=await call("spes",{query:"demonstration",pageSize:50}),value=await assigned.json();
      assert.equal(value.total,24);assert.ok(value.results.every((row:{module:string})=>row.module==="SPES"));
      assert.equal((await call("spes",{query:"demonstration",module:"TUPAD"})).status(),403);
      assert.equal((await(await call("unassigned",{query:"demonstration"})).json()).total,0);
      for(const [scope,status] of [["disabled",403],["revoked",403],["anonymous",401]] as const)assert.equal((await call(scope,{query:"demonstration"})).status(),status);
    });
    await scenario("compiled query refuses malformed payloads and cross-origin requests",async()=>{
      for(const data of [{query:"x",actorId:"forged"},{query:"x",pageSize:999},{query:"x\n"}])assert.equal((await page.request.post(origin+"/search/query",{headers:{Origin:origin},data})).status(),400);
      assert.equal((await page.request.post(origin+"/search/query",{headers:{Origin:"https://evil.invalid"},data:{query:"demonstration"}})).status(),403);
    });
    await scenario("compiled search UI filters, paginates and restores focused controls",async()=>{
      await page.getByLabel("Search authorized demonstration records").fill("demonstration");
      const results=page.getByRole("region",{name:"Authorized search results"});await expect(results.getByRole("listitem")).toHaveCount(10);
      await page.getByLabel("Module",{exact:true}).selectOption("SPES");await expect(results).toContainText("of 24 fictional results");
      const next=page.getByRole("button",{name:"Next",exact:true});await next.focus();await page.keyboard.press("Enter");await expect(results).toContainText("Page 2 of 3");await expect(next).toBeFocused();
      await expect(results.getByRole("link").first()).toHaveAttribute("href","/programs/spes");
    });
    await scenario("compiled search mobile layout and literal malicious-looking input stay safe",async()=>{
      await page.setViewportSize({width:375,height:900});await page.getByLabel("Search authorized demonstration records").fill("<img src=x onerror=alert(1)>");
      await expect(page.getByRole("heading",{name:"No matching records",exact:true})).toBeVisible();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(external,[]);assert.deepEqual(runtimeErrors,[]);
    });
    await scenario("compiled topbar search entry reaches the workspace without a placeholder",async()=>{
      await page.getByRole("link",{name:"Open global search",exact:true}).click();await expect(page).toHaveURL(origin+"/search");
      await expect(page.getByRole("heading",{name:"Start a search",exact:true})).toBeVisible();await expect(page.getByRole("dialog")).toHaveCount(0);
      assert.deepEqual(external,[]);assert.deepEqual(runtimeErrors,[]);
    });
    const reportSelection={type:"program-summary",program:"SPES",period:"all",status:"all"};
    const reportCall=(operation:string,data:unknown=reportSelection,scope="")=>page.request.post(origin+"/reports/"+operation,{headers:{Origin:origin,"x-report-fixture-scope":scope},data});
    await scenario("compiled reports SSR sends only scope metadata until generation",async()=>{
      await page.setViewportSize({width:1440,height:900});await page.goto(origin+"/reports-preview");
      await expect(page.getByText("Server egress guard: enabled",{exact:true})).toBeVisible();await expect(page.getByRole("region",{name:"Synthetic report preview"})).toHaveCount(0);
      await expect(page.getByRole("button",{name:"Download summary CSV",exact:true})).toBeDisabled();
    });
    await scenario("compiled report POST supports all ten scoped status summaries",async()=>{
      for(const program of ["TUPAD","SPES","LIVELIHOOD","OFW","TESDA","JOB_SEEKERS","JOB_REFERRALS","CDSP","GIP","ARTA"]){
        const response=await reportCall("preview",{...reportSelection,program});assert.equal(response.status(),200);const data=await response.json();assert.equal(data.total,24);assert.equal(data.artaRows.length,0);assert.doesNotMatch(JSON.stringify(data),/contact|sourceFile|birthdate|00000000-|5700\.00/);
      }
    });
    await scenario("compiled reporting periods distinguish unavailable, empty and missing dates",async()=>{
      const unavailable=await(await reportCall("preview",{...reportSelection,period:"2026-01"})).json();assert.equal(unavailable.state,"unavailable");assert.equal(unavailable.total,null);
      const selected=await(await reportCall("preview",{...reportSelection,program:"LIVELIHOOD",period:"2026-01"})).json();assert.equal(selected.total,11);assert.equal(selected.excludedUndated,1);
      const empty=await(await reportCall("preview",{...reportSelection,program:"LIVELIHOOD",period:"2027-01"})).json();assert.equal(empty.state,"empty");assert.equal(empty.total,0);
      assert.equal((await reportCall("export",{...reportSelection,period:"2026-01"})).status(),409);
    });
    await scenario("compiled ARTA preserves recorded fields while CSV exports only aggregate counts",async()=>{
      const selection={...reportSelection,type:"arta-recorded",program:"ARTA"};const report=await(await reportCall("preview",selection)).json();assert.equal(report.artaRows.length,24);
      assert.ok(report.artaRows.some((row:{status:string;actualDays:string})=>row.status==="Compliant"&&row.actualDays==="100"));
      const csv=await(await reportCall("export",selection)).text();assert.doesNotMatch(csv,/Demonstration Transaction|Actual Days|Target Processing Days/);assert.match(csv,/Compliant/);
    });
    await scenario("compiled CSV has UTF-8 bytes, safe disposition and private MIME headers",async()=>{
      const response=await reportCall("export");assert.equal(response.status(),200);assert.equal(response.headers()["content-type"],"text/csv; charset=utf-8");assert.equal(response.headers()["cache-control"],"private, no-store");
      assert.equal(response.headers()["content-disposition"],'attachment; filename="e-peso-synthetic-program-summary-spes-all-periods.csv"');
      const bytes=await response.body();assert.deepEqual([...bytes.subarray(0,3)],[239,187,191]);assert.match(bytes.toString("utf8"),/SYNTHETIC DEMONSTRATION ONLY/);
    });
    await scenario("compiled report identity, permission and assignment denial leaks no filename",async()=>{
      for(const [scope,status] of [["anonymous",401],["disabled",403],["viewer",403],["unassigned",403],["staff-spes",403],["revoked-export",403],["revoked-generate",403]] as const){
        const response=await reportCall("export",reportSelection,scope);assert.equal(response.status(),status);assert.equal(response.headers()["content-disposition"],undefined);assert.doesNotMatch(await response.text(),/filename|csv|total|counts|rows/);
      }
      assert.equal((await reportCall("preview",reportSelection,"staff-spes")).status(),200);assert.equal((await reportCall("preview",{...reportSelection,program:"TUPAD"},"staff-spes")).status(),403);
    });
    await scenario("compiled report cross-origin and forged fields are rejected",async()=>{
      assert.equal((await page.request.post(origin+"/reports/export",{headers:{Origin:"https://evil.invalid"},data:reportSelection})).status(),403);
      for(const data of [{...reportSelection,actorId:"forged"},{...reportSelection,filename:"private.csv"},{...reportSelection,status:"Certified"}])assert.equal((await reportCall("preview",data)).status(),400);
    });
    await scenario("compiled report browser generates a preview and downloads summary-only CSV",async()=>{
      await page.getByLabel("Program",{exact:true}).selectOption("SPES");await page.getByRole("button",{name:"Generate preview",exact:true}).click();
      const report=page.getByRole("region",{name:"Synthetic report preview"});await expect(report).toContainText("24 fictional records");
      const waiting=page.waitForEvent("download");await page.getByRole("button",{name:"Download summary CSV",exact:true}).click();assert.equal((await waiting).suggestedFilename(),"e-peso-synthetic-program-summary-spes-all-periods.csv");
      await expect(page.getByRole("status").filter({hasText:"Synthetic summary CSV downloaded"})).toBeVisible();
    });
    await scenario("compiled mobile ARTA preview and LMI unavailable controls preserve isolation",async()=>{
      await page.setViewportSize({width:375,height:900});await page.getByLabel("Report type",{exact:true}).selectOption("arta-recorded");await page.getByRole("button",{name:"Generate preview",exact:true}).click();
      await expect(page.getByRole("table",{name:"Synthetic ARTA recorded fields"})).toBeVisible();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.getByLabel("Report type",{exact:true}).selectOption("lmi");await expect(page.getByRole("button",{name:"Download PDF",exact:true})).toBeDisabled();
      assert.deepEqual(external,[]);assert.deepEqual(runtimeErrors,[]);
    });
    await scenario("compiled report retry sanitizes failure and restores a persistent focus target",async()=>{
      await page.getByLabel("Report type",{exact:true}).selectOption("program-summary");let fail=true;
      await page.route(origin+"/reports/preview",async route=>{if(fail)await route.fulfill({status:503,json:{error:"SYNTHETIC_PRIVATE_REPORT_DETAIL"}});else await route.continue();});
      try{
        await page.getByRole("button",{name:"Generate preview",exact:true}).click();
        await expect(page.getByRole("alert").filter({hasText:"The report could not be prepared."})).toBeVisible();
        await expect(page.getByText("SYNTHETIC_PRIVATE_REPORT_DETAIL",{exact:true})).toHaveCount(0);
        fail=false;await page.getByRole("button",{name:"Try again",exact:true}).click();
        await expect(page.getByRole("region",{name:"Synthetic report preview"})).toContainText("24 fictional records");
        await expect(page.getByRole("button",{name:"Generate preview",exact:true})).toBeFocused();
        assert.deepEqual(external,[]);assert.deepEqual(runtimeErrors,[]);
      }finally{await page.unroute(origin+"/reports/preview");}
    });
    const profileCall=(data:unknown,scope="",headers:Record<string,string>={})=>page.request.post(origin+"/profile/preview",{headers:{Origin:origin,"x-profile-fixture-scope":scope,...headers},data});
    await scenario("compiled self profile renders minimized own-account data and separate fictional editor",async()=>{
      await page.setViewportSize({width:1440,height:900});await page.goto(origin+"/profile-preview");
      await expect(page.getByText("Server egress guard: enabled",{exact:true})).toBeVisible();
      await expect(page.getByRole("region",{name:"Your signed-in account"})).toContainText("Fictional Account Operator");
      await expect(page.getByRole("region",{name:"Profile editing preview"})).toContainText("Fictional Profile Operator");
      await expect(page.locator('input[type="password"]')).toHaveCount(0);
    });
    await scenario("compiled profile POST validates only fictional name and preserves private response boundaries",async()=>{
      const response=await profileCall({fullName:"  Fictional Compiled Operator  "});assert.equal(response.status(),200);
      assert.deepEqual(await response.json(),{source:"synthetic",fullName:"Fictional Compiled Operator"});
      assert.equal(response.headers()["cache-control"],"private, no-store");assert.equal(response.headers()["set-cookie"],undefined);
    });
    await scenario("compiled profile denies disabled, mismatched, anonymous and unexpected identity failures",async()=>{
      for(const [scope,status] of [["anonymous",401],["disabled",403],["mismatched",403],["unavailable",503]] as const){
        const response=await profileCall({fullName:"Fictional"},scope);assert.equal(response.status(),status);assert.doesNotMatch(await response.text(),/PRIVATE|Operator|00000000-|fullName/);
      }
      assert.equal((await profileCall({fullName:"Fictional Viewer"},"viewer")).status(),200);
    });
    await scenario("compiled profile rejects privilege forgery, credential fields and cross-origin requests",async()=>{
      for(const field of ["id","userId","actorId","roleId","accountStatus","positionId","programs","email","password","avatarUrl"])assert.equal((await profileCall({fullName:"Fictional",[field]:"forged"})).status(),400);
      assert.equal((await profileCall({fullName:"Fictional"},"",{Origin:"https://evil.invalid"})).status(),403);
      assert.equal((await profileCall({fullName:""})).status(),400);
    });
    await scenario("compiled profile form posts through Next transport and never changes the own-account summary",async()=>{
      const own=page.getByRole("region",{name:"Your signed-in account"}),before=await own.textContent();
      await page.getByRole("button",{name:"Edit demo profile",exact:true}).click();const dialog=page.getByRole("dialog");
      await dialog.getByLabel(/^Display name/).fill("Fictional Compiled Revision");
      const submitted=page.waitForResponse(response=>new URL(response.url()).pathname==="/profile/preview"&&response.request().method()==="POST");
      await dialog.getByRole("button",{name:"Save record",exact:true}).click();assert.equal((await submitted).status(),200);
      await expect(page.getByText("Fictional Compiled Revision",{exact:true})).toBeVisible();assert.equal(await own.textContent(),before);
      await expect(page.getByRole("button",{name:"Edit demo profile",exact:true})).toBeFocused();
      await page.reload();await expect(page.getByText("Fictional Profile Operator",{exact:true})).toBeVisible();
    });
    await scenario("compiled profile mobile dialog protects dirty changes and keyboard focus",async()=>{
      await page.setViewportSize({width:375,height:900});const trigger=page.getByRole("button",{name:"Edit demo profile",exact:true});await trigger.focus();await page.keyboard.press("Enter");
      const field=page.getByRole("dialog").getByLabel(/^Display name/);await expect(field).toBeFocused();await field.fill("Fictional Unsaved");await page.keyboard.press("Escape");
      await expect(page.getByRole("alertdialog")).toBeVisible();await page.getByRole("button",{name:"Discard changes",exact:true}).click();await expect(trigger).toBeFocused();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(external,[]);assert.deepEqual(runtimeErrors,[]);
    });
    await scenario("compiled photo preview decodes local bytes, restores chooser focus and never uploads",async()=>{
      const bytes=await page.evaluate(()=>{const canvas=document.createElement("canvas");canvas.width=64;canvas.height=64;canvas.getContext("2d")!.fillRect(0,0,64,64);return canvas.toDataURL("image/png").split(",")[1];});
      const posts:string[]=[];const listener=(request:{method():string;url():string})=>{if(request.method()!=="GET")posts.push(new URL(request.url()).pathname);};page.on("request",listener);
      try{
        await page.getByLabel("Fictional photo file",{exact:true}).setInputFiles({name:"fictional-test.png",mimeType:"image/png",buffer:Buffer.from(bytes,"base64")});
        await expect(page.getByRole("img",{name:"Temporary fictional profile photo preview",exact:true})).toBeVisible();
        await expect(page.getByRole("button",{name:"Choose preview photo",exact:true})).toBeFocused();
        await page.getByRole("button",{name:"Clear photo preview",exact:true}).click();assert.deepEqual(posts,[]);assert.deepEqual(external,[]);assert.deepEqual(runtimeErrors,[]);
      }finally{page.off("request",listener);}
    });
    const settingsCategory=async(name:string)=>{const selector=page.getByLabel("Settings category",{exact:true});if(await selector.isVisible())await selector.selectOption({label:name});else await page.getByRole("navigation",{name:"Settings categories",exact:true}).getByText(name,{exact:true}).click();};
    await scenario("compiled Settings hydrates all eight categories without inventing theme or delivery support",async()=>{
      await page.setViewportSize({width:1440,height:900});await page.goto(origin+"/settings-preview");
      await expect(page.getByText("Server egress guard: enabled",{exact:true})).toBeVisible();
      for(const name of ["Appearance","Account & Profile","Notifications","Language & Region","Accessibility","Privacy & Security","Workspace Preferences","System Information"]){await settingsCategory(name);await expect(page.getByRole("region",{name,exact:true})).toBeVisible();}
      await settingsCategory("Appearance");
      await expect(page.getByRole("button",{name:"Theme switching unavailable",exact:true})).toBeDisabled();
      await settingsCategory("Notifications");
      await expect(page.getByRole("button",{name:"Notification preferences unavailable",exact:true})).toBeDisabled();
      await settingsCategory("Language & Region");
      await expect(page.getByLabel("Display language",{exact:true})).toHaveValue("en");await expect(page.getByLabel("Display language",{exact:true}).locator("option")).toHaveCount(1);
      await settingsCategory("Appearance");
    });
    await scenario("compiled Settings respects actual view grants without privileged-role shortcuts",async()=>{
      for(const [scope,location] of [["anonymous","/login?next=%2Fadministration%2Fsettings"],["admin","/access-denied"],["revoked","/access-denied"],["disabled","/access-denied"],["forged","/access-denied"]]){
        const response=await page.request.get(origin+"/settings-preview?scope="+scope,{maxRedirects:0});assert.equal(response.status(),307);assert.equal(response.headers().location,location);
        assert.doesNotMatch(await response.text(),/settings-appearance|settings-language-value|Fictional Account Operator/);
      }
      const readonly=await page.request.get(origin+"/settings-preview?scope=readonly");assert.equal(readonly.status(),200);assert.match(await readonly.text(),/Application Settings/);
    });
    await scenario("compiled device appearance updates are truthful, brand-preserving and nonpersistent",async()=>{
      await page.emulateMedia({colorScheme:"dark"});await expect(page.getByRole("region",{name:"Appearance",exact:true}).getByRole("status")).toContainText("Dark (not applied)");
      assert.deepEqual(await page.evaluate(()=>({dark:document.documentElement.classList.contains("dark"),primary:getComputedStyle(document.documentElement).getPropertyValue("--primary").trim(),local:localStorage.length,session:sessionStorage.length})),{dark:false,primary:"#7e212a",local:0,session:0});
      await page.emulateMedia({colorScheme:"light"});await expect(page.getByRole("region",{name:"Appearance",exact:true}).getByRole("status")).toHaveText("Device appearance preference: Light.");
    });
    await scenario("compiled Settings account links preserve existing Profile and Supabase security boundaries",async()=>{
      await settingsCategory("Account & Profile");
      await expect(page.getByRole("link",{name:"Open profile",exact:true})).toHaveAttribute("href","/profile");
      await expect(page.getByRole("link",{name:"Account security information",exact:true})).toHaveAttribute("href","/profile#account-security");
      await expect(page.locator('input[type="password"],input[name="roleId"],input[name="accountStatus"]')).toHaveCount(0);
    });
    await scenario("compiled Settings mobile focus and reduced motion use existing styles without overrides",async()=>{
      await page.setViewportSize({width:375,height:900});await page.emulateMedia({reducedMotion:"reduce"});
      await settingsCategory("Accessibility");
      await expect(page.getByRole("region",{name:"Accessibility",exact:true}).getByRole("status")).toContainText("On (device preference)");
      await settingsCategory("Account & Profile");
      const link=page.getByRole("link",{name:"Open profile",exact:true});await link.focus();await expect(link).toBeFocused();
      assert.ok(await link.evaluate(el=>parseFloat(getComputedStyle(el).transitionDuration)<=0.001));await page.keyboard.press("Tab");await expect(page.getByRole("link",{name:"Account security information",exact:true})).toBeFocused();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(external,[]);assert.deepEqual(runtimeErrors,[]);
    });
    const userInput={targetId:"demo-user-003",expectedVersion:1,submissionId:"00000000-0000-4000-8000-000000000100",operation:"role-draft",proposedRole:"VIEWER"};
    const userCall=(data:unknown,scope="",headers:Record<string,string>={})=>page.request.post(origin+"/administration/users/review",{headers:{Origin:origin,"x-users-fixture-scope":scope,...headers},data});
    await scenario("compiled users directory SSR is minimized and isolated from credentials/provider/DB",async()=>{
      await page.setViewportSize({width:1440,height:900});await page.goto(origin+"/users-preview");
      await expect(page.getByRole("heading",{name:"User Administration",exact:true})).toBeVisible();await expect(page.getByText("Server egress guard: enabled",{exact:true})).toBeVisible();
      await expect(page.getByRole("region",{name:"fictional office accounts",exact:true})).toContainText("1–10 of 24 records");
      await expect(page.getByRole("button",{name:"Create account — policy pending",exact:true})).toBeDisabled();
      await expect(page.locator('input[type="password"],input[name="actorId"],input[name="email"]')).toHaveCount(0);
    });
    await scenario("compiled users leaf boundary denies unauthorized and disabled identities without directory payload",async()=>{
      for(const [scope,location] of [["anonymous","/login?next=%2Fadministration%2Fusers"],["staff","/access-denied"],["encoder","/access-denied"],["viewer","/access-denied"],["disabled","/access-denied"],["mismatched","/access-denied"],["revoked","/access-denied"],["unknown","/access-denied"]]){
        const response=await page.request.get(origin+"/users-preview?scope="+scope,{maxRedirects:0});assert.equal(response.status(),307);assert.equal(response.headers().location,location);assert.doesNotMatch(await response.text(),/demo.operator|Fictional Office Account|draft-role|24 records/);
      }
      await page.goto(origin+"/users-preview?scope=admin");await expect(page.getByRole("button",{name:"View Fictional Office Account 03",exact:true})).toBeVisible();await expect(page.getByRole("button",{name:/Draft role request for/})).toHaveCount(0);
    });
    await scenario("compiled users POST checks actual grants, ACTIVE status and reserved-role authority",async()=>{
      for(const [scope,status] of [["anonymous",401],["disabled",403],["mismatched",403],["revoked",403],["no-role",403],["admin",403],["forged-admin",403],["staff",403],["unavailable",503]]){
        const response=await userCall(userInput,scope as string);assert.equal(response.status(),status);assert.doesNotMatch(await response.text(),/PRIVATE|demo-user|proposedRole|submissionId/);
      }
      const response=await userCall(userInput);assert.equal(response.status(),200);assert.equal((await response.json()).state,"LOCAL_DRAFT_NOT_APPLIED");assert.match(response.headers()["cache-control"],/private, no-store/);
    });
    await scenario("compiled users rejects self/SA targets, forged fields, stale version and cross-origin review",async()=>{
      assert.equal((await userCall(userInput,"self")).status(),403);assert.equal((await userCall({...userInput,targetId:"demo-user-001"})).status(),403);
      for(const field of ["actorId","permissions","roleId","programs","password"])assert.equal((await userCall({...userInput,[field]:"forged"})).status(),400);
      assert.equal((await userCall({...userInput,proposedRole:"SUPER_ADMIN"})).status(),400);assert.equal((await userCall({...userInput,expectedVersion:2})).status(),409);
      assert.equal((await userCall({...userInput,targetId:"demo-user-025"})).status(),400);assert.equal((await userCall(userInput,"",{Origin:"https://evil.invalid"})).status(),403);
    });
    await scenario("compiled users browser reviews role draft through Next transport without applying it",async()=>{
      await page.goto(origin+"/users-preview");await page.getByRole("searchbox").fill("demo.operator.03");
      const trigger=page.getByRole("button",{name:"Draft role request for Fictional Office Account 03",exact:true});await trigger.click();await page.getByRole("dialog").getByLabel("Proposed role").selectOption("VIEWER");
      const sent=page.waitForResponse(response=>new URL(response.url()).pathname==="/administration/users/review"&&response.request().method()==="POST");
      await page.getByRole("dialog").getByRole("button",{name:"Review draft",exact:true}).click();assert.equal((await sent).status(),200);
      await expect(page.getByRole("region",{name:"Local planning drafts"})).toContainText("Proposed role: Viewer");await expect(trigger).toBeFocused();await expect(page.getByRole("row").filter({hasText:"demo.operator.03"})).toContainText("Staff");
      await expect(page.getByRole("searchbox")).toHaveValue("demo.operator.03");assert.deepEqual(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length})),{local:0,session:0});
      await page.reload();await expect(page.getByText("No local drafts.",{exact:true})).toBeVisible();
    });
    await scenario("compiled users combined filters, mobile detail keyboard focus and cancellation remain usable",async()=>{
      await page.setViewportSize({width:375,height:900});await page.getByLabel("Role",{exact:true}).selectOption("STAFF");await page.getByLabel("Account status",{exact:true}).selectOption("ACTIVE");
      await expect(page.getByRole("region",{name:"fictional office accounts",exact:true})).toContainText("1–4 of 4 records");
      const trigger=page.getByRole("button",{name:"View Fictional Office Account 03",exact:true});await trigger.focus();await page.keyboard.press("Enter");await expect(page.getByRole("dialog").getByRole("heading",{name:"Fictional Office Account 03",exact:true})).toBeFocused();
      await page.keyboard.press("Escape");await expect(trigger).toBeFocused();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.getByRole("button",{name:"Draft profile correction for Fictional Office Account 03",exact:true}).click();await page.getByRole("dialog").getByLabel(/^Proposed display name/).fill("Fictional Dirty");await page.keyboard.press("Escape");
      await expect(page.getByRole("alertdialog").getByRole("button",{name:"Keep editing",exact:true})).toBeFocused();await page.getByRole("alertdialog").getByRole("button",{name:"Discard changes",exact:true}).click();await expect(page.getByRole("dialog")).toHaveCount(0);
      assert.deepEqual(external,[]);assert.deepEqual(runtimeErrors,[]);
    });
    await runUiAcceptance(page, origin, scenario);
    await runAnalyticsAcceptance(page, origin, scenario);
    await runThemeAcceptance(page, origin, scenario);
    await runGlassAcceptance(page, origin, scenario);
    await runReferenceAcceptance(page, origin, scenario);
    await runSettingsAcceptance(page, origin, scenario);
    await runTupadImportAcceptance(page,origin,scenario);
    await captureSyntheticImport(page);
    await scenario("compiled visual acceptance has no runtime exceptions or external requests", async () => { assert.deepEqual(runtimeErrors, []); assert.deepEqual(external, []); });
    process.stdout.write(JSON.stringify({ compiledPresentation: true, authentication: "mocked", databaseAccess: false, liveSupabaseAccess: false, passed, failed: failures.length }) + "\n");
    if (failures.length) process.exitCode = 1;
  } finally { try { await context.close(); } finally { await browser.close(); } }
}
void main().catch(() => { process.stderr.write("ISOLATED_DASHBOARD_VERIFICATION_FAILED\n"); process.exitCode = 1; }).finally(stop);

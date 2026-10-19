/** Real compiled Server Action POST refusal checks, NO database/provider.
 * Identity is a synthetic fixture cookie. This never verifies hosted Auth,
 * successful persistence, database concurrency or audit transaction execution.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import { presentationFingerprint } from "../dashboard/presentation-fingerprint.mjs";
import { spesFormDefaults } from "../../src/features/spes/form-validation";

const origin="http://127.0.0.1:4321",fixture=path.resolve("tests/tupad-persistence/next-fixture");
let child:ChildProcess|undefined;
async function stop(){
  if(!child||child.exitCode!==null||child.signalCode!==null)return;
  const ended=once(child,"exit");child.kill("SIGTERM");const force=setTimeout(()=>{if(child?.exitCode===null&&child.signalCode===null)child.kill("SIGKILL");},3000);
  await ended;clearTimeout(force);
}
async function main(){
  assert.equal(process.argv.slice(2).join(" "),"--isolated-readiness-no-database");
  assert.equal(path.resolve("."),"/home/vergelvillaranda/e-peso-mercedes");
  assert.ok(!readdirSync(fixture).some(name=>/^\.env(?:\.|$)/.test(name)));
  const compiled=readFileSync(path.join(fixture,".next/server/app/spes/page.js"),"utf8");
  assert.ok(compiled.includes("SPES_ISOLATED_DB_TARGET_REFUSED")&&!compiled.includes("NEXT_PUBLIC_SUPABASE_URL"));
  await new Promise<void>((resolve,reject)=>{const probe=net.createServer();probe.once("error",reject);probe.listen({host:"127.0.0.1",port:4321,exclusive:true},()=>probe.close(error=>error?reject(error):resolve()));});
  const env:NodeJS.ProcessEnv={NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",TUPAD_ACTION_FIXTURE:"isolated-only",SPES_ACTION_FIXTURE:"isolated-only"};
  for(const key of ["PATH","HOME","USER","LOGNAME","LANG","XDG_RUNTIME_DIR","TMPDIR"])if(process.env[key])env[key]=process.env[key];
  assert.ok(!Object.keys(env).some(key=>/DATABASE|SUPABASE|SPES_FIXTURE_/.test(key)));
  child=spawn(process.execPath,["--require",path.resolve("tests/integration-readiness/no-database-guard.cjs"),path.resolve("node_modules/next/dist/bin/next"),"start","--hostname","127.0.0.1","--port","4321"],{cwd:fixture,env,stdio:["ignore","pipe","pipe"]});
  child.stdout!.on("data",()=>{});child.stderr!.on("data",()=>{});
  let ready=false;
  for(let attempt=0;attempt<100;attempt++){
    if(child.exitCode!==null)break;
    try{const response=await fetch(origin+"/spes",{signal:AbortSignal.timeout(500)});if(response.ok){const html=await response.text();assert.ok(html.includes(`name="isolated-source-fingerprint" content="${presentationFingerprint(process.cwd())}"`));ready=true;break;}}catch{/* Own credential-free fixture startup only. */}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.ok(ready);
  const browser=await chromium.launch({channel:"chrome",headless:true,chromiumSandbox:true});
  const context=await browser.newContext({serviceWorkers:"block"});let passed=0;const failures:string[]=[],external:string[]=[],runtimeErrors:string[]=[];
  try{
    await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():(external.push("external request refused"),route.abort()));
    const page=await context.newPage();page.on("pageerror",()=>runtimeErrors.push("runtime exception"));await page.goto(origin+"/spes");
    let captured:{headers:Record<string,string>;body:string}|undefined;
    const id="00000000-0000-4000-8000-000000000001";
    async function actor(value:string|null){await context.clearCookies();if(value)await context.addCookies([{name:"sp-fixture-user",value,url:origin,httpOnly:true,sameSite:"Lax"}]);}
    async function invoke(mode:"Create"|"Edit",input:unknown){
      await page.getByLabel("SPES action payload",{exact:true}).fill(JSON.stringify(input));
      const sent=page.waitForRequest(request=>request.method()==="POST"&&Boolean(request.headers()["next-action"]));
      const received=page.waitForResponse(response=>response.request().method()==="POST"&&Boolean(response.request().headers()["next-action"]));
      const button=page.getByRole("button",{name:`${mode} SPES through Server Action`,exact:true});await button.click();const request=await sent;
      const headers:Record<string,string>={};for(const name of ["next-action","content-type","accept","next-router-state-tree"])if(request.headers()[name])headers[name]=request.headers()[name];
      captured={headers,body:request.postData()??""};assert.equal((await received).status(),200);await expect(button).toBeEnabled();const output=page.getByLabel("SPES action result",{exact:true});await expect(output).not.toHaveText("");
      return JSON.parse((await output.textContent())!);
    }
    async function scenario(name:string,run:()=>Promise<void>){try{await run();passed++;process.stdout.write(JSON.stringify({scenario:name,result:"passed"})+"\n");}catch{failures.push(name);process.stdout.write(JSON.stringify({scenario:name,result:"failed"})+"\n");}}
    const create={submissionId:"00000000-0000-4000-8000-000000000100",values:{...spesFormDefaults(),studentName:"Fictional readiness student",allowance:"12.34"}};
    await scenario("compiled fixture has no database credentials and zero outgoing connections",async()=>{await expect(page.getByLabel("Blocked server egress attempts")).toHaveText("0");await expect(page.getByRole("heading",{name:/mocked authentication/})).toBeVisible();});
    await scenario("anonymous actual Server Action POST is denied",async()=>{await actor(null);assert.deepEqual(await invoke("Create",create),{ok:false,error:"denied"});});
    await scenario("malformed identity cookie does not authorize Server Action",async()=>{await actor("not-a-real-identity");assert.deepEqual(await invoke("Create",create),{ok:false,error:"denied"});});
    await scenario("valid mocked identity and payload cannot fall back to an elevated database",async()=>{await actor(id);assert.deepEqual(await invoke("Create",create),{ok:false,error:"unavailable"});});
    await scenario("forged actor and permission fields are rejected before database selection",async()=>{for(const field of ["actorId","role","permissions","createdBy"])assert.deepEqual(await invoke("Create",{...create,[field]:"SYNTHETIC_PRIVATE_FORGERY"}),{ok:false,error:"validation"});});
    await scenario("malformed edit is rejected; valid edit remains unavailable without database configuration",async()=>{assert.deepEqual(await invoke("Edit",{id,expectedVersion:0,values:create.values}),{ok:false,error:"validation"});assert.deepEqual(await invoke("Edit",{id,expectedVersion:1,values:create.values}),{ok:false,error:"unavailable"});});
    await scenario("cross-origin replay is rejected by actual Next action handling",async()=>{
      assert.ok(captured?.body);const response=await page.request.post(origin+"/spes",{headers:{...captured.headers,Origin:"https://evil.invalid"},data:captured.body});assert.ok(response.status()>=400);
      assert.doesNotMatch(await response.text(),/SYNTHETIC_PRIVATE_FORGERY|SPES_FIXTURE_PASSWORD|DATABASE_MIGRATION_URL/);
    });
    await scenario("denials produce no database attempts, external browser calls or runtime exceptions",async()=>{await page.reload();await expect(page.getByLabel("Blocked server egress attempts")).toHaveText("0");assert.deepEqual(external,[]);assert.deepEqual(runtimeErrors,[]);});
    process.stdout.write(JSON.stringify({compiledServerActionPosts:true,authentication:"mocked",databaseAccess:false,hostedAccess:false,passed,failed:failures.length})+"\n");if(failures.length)process.exitCode=1;
  }finally{try{await context.close();}finally{await browser.close();}}
}
void main().catch(()=>{process.stderr.write("ISOLATED_COMPILED_READINESS_DENIAL_CHECK_FAILED\n");process.exitCode=1;}).finally(stop);

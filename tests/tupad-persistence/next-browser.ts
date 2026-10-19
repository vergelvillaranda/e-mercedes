import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { readFileSync, readdirSync, statSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { chromium, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import type postgres from "postgres";
import { tupadFormDefaults } from "../../src/features/tupad/form-validation";

const origin="http://127.0.0.1:4320",fixture=path.resolve("tests/tupad-persistence/next-fixture");
type Result={ok:boolean;data?:{id:string;version:number};error?:string};
type Dependencies={
  database:string;runtime:string;password:string;ids:Record<string,string>;maintenance:ReturnType<typeof postgres>;
  scenario:(name:string,run:()=>Promise<void>)=>Promise<void>;
  check:(value:unknown)=>asserts value;
  counts:()=>Promise<{records:number;audits:number}>;
};
function input(){return{submissionId:randomUUID(),values:{...tupadFormDefaults(),tupadId:"ACTION-REPEATED",firstName:"Fictional",lastName:"Action applicant"}};}
async function availablePort(){
  await new Promise<void>((resolve,reject)=>{const probe=net.createServer();probe.once("error",reject);probe.listen({host:"127.0.0.1",port:4320,exclusive:true},()=>probe.close(error=>error?reject(error):resolve()));});
}
function safeEnvironment(){
  const environment:NodeJS.ProcessEnv={NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",TUPAD_ACTION_FIXTURE:"isolated-only"};
  for(const key of ["PATH","HOME","USER","LOGNAME","LANG","XDG_RUNTIME_DIR","TMPDIR"]){if(process.env[key])environment[key]=process.env[key];}
  return environment;
}
async function stop(child:ChildProcess|undefined){
  if(!child||child.exitCode!==null||child.signalCode!==null)return;
  const ended=once(child,"exit");child.kill("SIGTERM");
  const force=setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill("SIGKILL");},3000);
  await ended;clearTimeout(force);
}

/** Compiled Next.js/React Server Action transport + actual SQL service. Only
 * provider identity and private DB connector are replaced in THIS test app.
 * No production app environment, profile, endpoint, build config or DB is used.
 */
export async function runNextActionBrowser(dependencies:Dependencies){
  const {database,runtime,password,ids,maintenance,scenario,counts}=dependencies;
  const check:Dependencies["check"]=dependencies.check;
  let child:ChildProcess|undefined,browser:Browser|undefined,context:BrowserContext|undefined,page:Page|undefined,ready=false;
  const violations:string[]=[];
  let createTransport:{headers:Record<string,string>;body:string}|undefined;
  async function actor(key:string|null){
    await context!.clearCookies();
    if(key)await context!.addCookies([{name:"tp-fixture-user",value:ids[key],url:origin,httpOnly:true,sameSite:"Lax"}]);
  }
  async function invoke(mode:"Create"|"Edit",payload:unknown):Promise<Result>{
    let stage="FILLS";
    try{
      await page!.getByLabel("Action payload",{exact:true}).fill(JSON.stringify(payload));stage="CLICK";
      const sent=page!.waitForRequest(request=>request.method()==="POST"&&request.headers()["next-action"]!==undefined);
      await page!.getByRole("button",{name:`${mode} through Server Action`,exact:true}).click();stage="WAITS";
      const request=await sent;
      if(mode==="Create")createTransport={headers:request.headers(),body:request.postData()??""};
      await expect(page!.getByLabel("Action result",{exact:true})).not.toHaveText("");stage="PARSE";
      return JSON.parse((await page!.getByLabel("Action result",{exact:true}).textContent())!);
    }catch{throw Object.assign(new Error("ACTION_TRANSPORT_CHECK_FAILED"),{code:stage});}
  }
  try{
    await scenario("compiled Next fixture preflight and isolated startup",async()=>{
      const built=statSync(path.join(fixture,".next/BUILD_ID")).mtimeMs;
      for(const name of ["actions.ts","action-origin.ts","action-runtime.ts","service.ts","repository.ts","validation.ts","schema.ts","errors.ts"])
        check(statSync(path.resolve("src/features/tupad/persistence",name)).mtimeMs<=built);
      for(const name of ["runtime.ts","mock-auth.ts","next.config.mjs","app/page.tsx"])
        check(statSync(path.join(fixture,name)).mtimeMs<=built);
      const compiled=readFileSync(path.join(fixture,".next/server/app/page.js"),"utf8");
      check(compiled.includes("tp-fixture-user")&&compiled.includes("ISOLATED_DB_CONFIGURATION_REFUSED")&&!compiled.includes("NEXT_PUBLIC_SUPABASE_URL"));
      check(statSync(path.resolve("src/features/tupad/form-validation.ts")).mtimeMs<=built);
      check(process.env.TUPAD_ACTION_FIXTURE===undefined); // no ambient test-mode override
      await availablePort();
      const env={...safeEnvironment(),TUPAD_FIXTURE_DATABASE:database,TUPAD_FIXTURE_RUNTIME:runtime,TUPAD_FIXTURE_PASSWORD:password};
      child=spawn(process.execPath,[path.resolve("node_modules/next/dist/bin/next"),"start","--hostname","127.0.0.1","--port","4320"],{cwd:fixture,env,stdio:["ignore","pipe","pipe"]});
      // No raw server/provider/query output is persisted or printed.
      child.stdout!.on("data",()=>{});child.stderr!.on("data",()=>{});
      let found=false;
      for(let attempt=0;attempt<100;attempt++){
        if(child.exitCode!==null)break;
        try{const response=await fetch(origin,{signal:AbortSignal.timeout(500)});if(response.ok&&(await response.text()).includes("Isolated TUPAD Server Action fixture")){found=true;break;}}catch{/* Own loopback server still starting. */}
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      check(found&&child.exitCode===null);
      browser=await chromium.launch({channel:"chrome",headless:true,chromiumSandbox:true});
      context=await browser.newContext({serviceWorkers:"block"});
      context.setDefaultTimeout(10000);
      await context.route("**/*",route=>{
        if(new URL(route.request().url()).origin!==origin){violations.push("External request refused");return route.abort();}
        return route.continue();
      });
      page=await context.newPage();await page.goto(origin);
      await expect(page.getByRole("heading",{name:/mocked authentication/})).toBeVisible();ready=true;
    });
    if(!ready)return;
    let created:{id:string;version:number};const first=input();
    await scenario("real action POST denies anonymous identity before SQL mutation",async()=>{
      await actor(null);const before=await counts();const result=await invoke("Create",input());check(!result.ok&&result.error==="denied");
      const after=await counts();check(after.records===before.records&&after.audits===before.audits);
    });
    await scenario("real action POST creates through restricted runtime and returns minimal DTO",async()=>{
      await actor("STAFF");const result=await invoke("Create",first);check(result.ok&&result.data);created=result.data;
      check(JSON.stringify(Object.keys(result.data).sort())==='["id","version"]'&&result.data.version===1);
      const [record]=await maintenance`SELECT created_by,status FROM app.tupad_participations WHERE id=${created.id}`;check(record.created_by===ids.STAFF&&record.status==="Pending");
    });
    await scenario("real action POST permits repeated TUPAD ID but rejects submission replay",async()=>{
      check((await invoke("Create",input())).ok);const before=await counts();
      const result=await invoke("Create",first);check(!result.ok&&result.error==="duplicate");
      const after=await counts();check(after.records===before.records&&after.audits===before.audits);
    });
    await scenario("real action POST rejects forged actor, browser permissions and provenance",async()=>{
      const before=await counts();
      for(const payload of [{...input(),actorId:ids.SUPER_ADMIN},{...input(),permissions:["tupad.create"]},
        {...input(),values:{...input().values,sourceFile:"FORGED"}}, {...input(),values:{...input().values,source_sheet:"FORGED"}}]){
        const result=await invoke("Create",payload);check(!result.ok&&result.error==="validation");
      }
      const edit=await invoke("Edit",{id:created.id,expectedVersion:1,values:{...input().values,sourceSheet:"FORGED"}});check(!edit.ok&&edit.error==="validation");
      const after=await counts();check(after.records===before.records&&after.audits===before.audits);
    });
    await scenario("real action POST enforces VIEWER, disabled and unassigned denials",async()=>{
      const before=await counts();
      for(const key of ["VIEWER","DISABLED","UNASSIGNED"]){
        await actor(key);const result=await invoke("Create",input());check(!result.ok&&result.error==="denied");
        const edit=await invoke("Edit",{id:created.id,expectedVersion:1,values:input().values});check(!edit.ok&&edit.error==="denied");
      }
      const after=await counts();check(after.records===before.records&&after.audits===before.audits);
    });
    await scenario("real action POST validates required fields, dates, days and exact decimals",async()=>{
      await actor("ENCODER");const before=await counts();
      const invalid:Record<string,string>[]=[{firstName:""},{birthdate:"2025-02-29"},{daysWorked:"-1"},{totalAmount:"1.009"}];
      for(const changed of invalid){const result=await invoke("Create",{...input(),values:{...input().values,...changed}});check(!result.ok&&result.error==="validation");}
      const after=await counts();check(after.records===before.records&&after.audits===before.audits);
    });
    await scenario("real Edit action binds actor, preserves exact amount and rejects stale version",async()=>{
      await actor("ENCODER");
      const update={id:created.id,expectedVersion:1,values:{...input().values,totalAmount:"0.01"}};
      const result=await invoke("Edit",update);check(result.ok&&result.data?.version===2);
      const [record]=await maintenance`SELECT updated_by,total_amount,status FROM app.tupad_participations WHERE id=${created.id}`;
      check(record.updated_by===ids.ENCODER&&record.total_amount==="0.01"&&record.status==="Pending");
      const before=await counts();const stale=await invoke("Edit",update);check(!stale.ok&&stale.error==="conflict");
      const after=await counts();check(after.records===before.records&&after.audits===before.audits);
    });
    await scenario("real action audit failure rolls back data and sanitizes SQL diagnostic",async()=>{
      await actor("STAFF");const before=await counts();
      await maintenance.unsafe(`REVOKE INSERT (id) ON app.audit_logs FROM ${runtime}`);
      try{
        const result=await invoke("Create",input());check(JSON.stringify(result)==='{"ok":false,"error":"unavailable"}');
        const edit=await invoke("Edit",{id:created.id,expectedVersion:2,values:input().values});check(JSON.stringify(edit)==='{"ok":false,"error":"unavailable"}');
        const after=await counts();check(after.records===before.records&&after.audits===before.audits);
        const [record]=await maintenance`SELECT version FROM app.tupad_participations WHERE id=${created.id}`;check(record.version===2);
      }finally{await maintenance.unsafe(`GRANT INSERT (id) ON app.audit_logs TO ${runtime}`);}
    });
    await scenario("Next framework rejects cross-origin action POST before record/audit mutation",async()=>{
      await actor("STAFF");const before=await counts();
      check(createTransport&&createTransport.body.length>0);
      // Use the real browser-generated action ID/encoding, but send the attack
      // with an explicit HTTP client: browsers can rewrite forbidden Origin
      // headers during request interception. Do not weaken Next's CSRF checks.
      const headers:Record<string,string>={origin:"https://untrusted.example.invalid"};
      for(const name of ["next-action","content-type","accept","next-router-state-tree"])
        if(createTransport.headers[name])headers[name]=createTransport.headers[name];
      const response=await context!.request.post(origin+"/",{headers,data:createTransport.body,maxRedirects:0});
      check(response.status()>=400);
      const after=await counts();check(after.records===before.records&&after.audits===before.audits);
    });
    await scenario("compiled browser assets contain no DB adapter, credentials or external requests",async()=>{
      const chunks=path.join(fixture,".next/static/chunks");
      function inspect(directory:string){for(const name of readdirSync(directory,{withFileTypes:true})){
        const file=path.join(directory,name.name);if(name.isDirectory())inspect(file);else if(name.name.endsWith(".js")){
          const source=readFileSync(file,"utf8");check(!source.includes(password)&&!source.includes("TUPAD_FIXTURE_PASSWORD")&&!source.includes("e_peso_lp_9ktimlx0"));
        }
      }}
      inspect(chunks);check(violations.length===0);
    });
  }finally{
    await context?.close();await browser?.close();await stop(child);
  }
}

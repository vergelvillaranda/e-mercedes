import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { presentationFingerprint } from "../dashboard/presentation-fingerprint.mjs";
import type postgres from "postgres";

type Dependencies={database:string;runtime:string;password:string;socket:string;ids:Record<string,string>;maintenance:ReturnType<typeof postgres>;input:()=>unknown;counts:()=>Promise<string>;scenario:(name:string,run:()=>Promise<void>)=>Promise<void>;check:(value:unknown)=>asserts value};
/** Real compiled Next.js POST + restricted SQL; provider identity is mocked.
 * Child credentials are fresh synthetic runtime credentials, never hosted env. */
export async function runT3NextActions(d:Dependencies){
  const origin="http://127.0.0.1:4331",fixture=path.resolve("tests/tupad-persistence/next-fixture");
  let child:ChildProcess|undefined;
  const browser=await chromium.launch({channel:"chrome",headless:true,chromiumSandbox:true});
  const context=await browser.newContext({serviceWorkers:"block"});context.setDefaultTimeout(10000);
  const external:string[]=[];
  await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():(external.push("blocked"),route.abort()));
  const page=await context.newPage();
  let transport:{headers:Record<string,string>;body:string}|undefined;
  const actor=async(key:string|null)=>{await context.clearCookies();if(key)await context.addCookies([{name:"tp-fixture-user",value:d.ids[key],url:origin,httpOnly:true,sameSite:"Lax"}]);};
  const invoke=async(payload:unknown,decision=false)=>{
    await page.getByLabel("T3 synthetic payload",{exact:true}).fill(JSON.stringify(payload));
    const request=page.waitForRequest(request=>request.method()==="POST"&&Boolean(request.headers()["next-action"]));
    await page.getByRole("button",{name:decision?"Decide through TUPAD Server Action":"Create through T3 Server Action",exact:true}).click();const sent=await request;transport={headers:sent.headers(),body:sent.postData()??""};
    await expect(page.getByLabel("T3 result",{exact:true})).not.toHaveText("");
    return JSON.parse((await page.getByLabel("T3 result",{exact:true}).textContent())!) as {ok:boolean;data?:{id:string;version:number;duplicateWarning:boolean};error?:string};
  };
  try{
    const env:NodeJS.ProcessEnv={NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",TUPAD_ACTION_FIXTURE:"isolated-only",ARTA_ACTION_FIXTURE:"isolated-only",TUPAD_T3_DB:d.database,TUPAD_T3_USER:d.runtime,TUPAD_T3_PASSWORD:d.password,TUPAD_T3_SOCKET:d.socket};
    for(const key of ["PATH","HOME","USER","LOGNAME","LANG"])if(process.env[key])env[key]=process.env[key];
    if(!readFileSync(path.join(fixture,".next/BUILD_ID"),"utf8").trim())throw new Error("COMPILED_FIXTURE_REQUIRED");
    child=spawn(process.execPath,["--require",path.join(fixture,"arta-network-guard.cjs"),path.resolve("node_modules/next/dist/bin/next"),"start","--hostname","127.0.0.1","--port","4331"],{cwd:fixture,env,stdio:["ignore","pipe","pipe"]});
    child.stdout!.on("data",()=>{});child.stderr!.on("data",()=>{});
    let ready=false;for(let n=0;n<100;n++){if(child.exitCode!==null)break;try{const response=await fetch(origin+"/dashboard-preview",{signal:AbortSignal.timeout(500)});if(response.ok){const html=await response.text();d.check(html.includes(`name="isolated-source-fingerprint" content="${presentationFingerprint(path.resolve("."))}"`));ready=true;break;}}catch{/* Owned startup only. */}await new Promise(resolve=>setTimeout(resolve,100));}
    d.check(ready);await page.goto(origin+"/t3-actions");
    await d.scenario("compiled T3 action accepts an assigned individual STAFF creator through restricted SQL",async()=>{await actor("MANAGER");const before=JSON.parse(await d.counts()),result=await invoke(d.input());d.check(result.ok&&result.data?.version===1);const after=JSON.parse(await d.counts());d.check(after.records===before.records+1&&after.audits===before.audits+1);d.check(JSON.stringify(Object.keys(result.data!).sort())==='["duplicateWarning","id","version"]');});
    await d.scenario("compiled T3 action denies anonymous, ordinary STAFF, ENCODER, disabled and unassigned",async()=>{const before=await d.counts();for(const key of [null,"STAFF","ENCODER","VIEWER","DISABLED","UNASSIGNED"]){await actor(key);const result=await invoke(d.input());d.check(!result.ok&&result.error==="denied");}d.check(await d.counts()===before);});
    await d.scenario("compiled T3 action rejects forged actor and provenance fields without mutation",async()=>{await actor("MANAGER");const before=await d.counts();for(const extra of [{actorId:d.ids.SUPER_ADMIN},{sourceFile:"FORGED.xlsx"},{paymentStatus:"Released"}]){const result=await invoke({...d.input() as object,...extra});d.check(!result.ok&&result.error==="validation");}d.check(await d.counts()===before);});
    await d.scenario("compiled T3 action audit failure rolls back and returns a sanitized category",async()=>{await actor("MANAGER");const before=await d.counts();await d.maintenance.unsafe(`REVOKE INSERT(id) ON app.audit_logs FROM ${d.runtime}`);try{const result=await invoke(d.input());d.check(JSON.stringify(result)==='{"ok":false,"error":"unavailable"}');d.check(await d.counts()===before);}finally{await d.maintenance.unsafe(`GRANT INSERT(id) ON app.audit_logs TO ${d.runtime}`);}});
    await d.scenario("compiled decision action enforces independent reviewer capability and atomic approval",async()=>{
      await actor("MANAGER");const created=await invoke(d.input());d.check(created.ok&&created.data);
      const decision={id:created.data.id,expectedVersion:1,requestId:randomUUID(),action:"approve",reason:""},before=await d.counts();
      for(const key of [null,"STAFF","ADMIN","ENCODER","VIEWER","DISABLED","UNASSIGNED"]){await actor(key);const result=await invoke(decision,true);d.check(!result.ok&&result.error==="denied");}d.check(await d.counts()===before);
      await actor("MANAGER");const approved=await invoke(decision,true);d.check(approved.ok&&approved.data?.version===2);
      const [row]=await d.maintenance`SELECT category,application_decision,workflow_status,payment_status,(SELECT count(*)::int FROM app.tupad_application_decisions WHERE record_id=${created.data.id}) AS history FROM app.tupad_records WHERE id=${created.data.id}`;
      d.check(row.category==="Applicants"&&row.application_decision==="Approved"&&row.workflow_status==="Pending"&&row.payment_status===null&&row.history===1);
      const replay=await invoke(decision,true);d.check(!replay.ok&&replay.error==="duplicate");
      const reopen=await invoke({...decision,expectedVersion:2,requestId:randomUUID(),action:"reopen",reason:"Synthetic reconsideration"},true);d.check(!reopen.ok&&reopen.error==="denied");
      await actor("SUPER_ADMIN");const reopened=await invoke({...decision,expectedVersion:2,requestId:randomUUID(),action:"reopen",reason:"Synthetic reconsideration"},true);d.check(reopened.ok&&reopened.data?.version===3);
      for(const extra of [{actorId:d.ids.STAFF},{sourceSheet:"forged"},{applicationDecision:"Approved"}]){const forged=await invoke({...decision,...extra},true);d.check(!forged.ok&&forged.error==="validation");}
      const stale=await invoke({...decision,requestId:randomUUID()},true);d.check(!stale.ok&&stale.error==="conflict");
    });
    await d.scenario("compiled decision action audit failure rolls back projection and history",async()=>{
      await actor("SUPER_ADMIN");const created=await invoke(d.input());d.check(created.ok&&created.data);const id=created.data.id,before=await d.counts();
      await d.maintenance.unsafe(`REVOKE INSERT(id) ON app.audit_logs FROM ${d.runtime}`);
      try{const result=await invoke({id,expectedVersion:1,requestId:randomUUID(),action:"not_approve",reason:"Synthetic review"},true);d.check(!result.ok&&result.error==="unavailable");d.check(await d.counts()===before);const [row]=await d.maintenance`SELECT application_decision,version,(SELECT count(*)::int FROM app.tupad_application_decisions WHERE record_id=${id}) AS history FROM app.tupad_records WHERE id=${id}`;d.check(row.application_decision==="Pending Review"&&row.version===1&&row.history===0);}finally{await d.maintenance.unsafe(`GRANT INSERT(id) ON app.audit_logs TO ${d.runtime}`);}
    });
    await d.scenario("compiled T3 action rejects cross-origin POST before SQL changes",async()=>{d.check(transport);const before=await d.counts(),headers:Record<string,string>={origin:"https://untrusted.example.invalid"};for(const name of ["next-action","content-type","accept","next-router-state-tree"])if(transport.headers[name])headers[name]=transport.headers[name];const response=await context.request.post(origin+"/t3-actions",{headers,data:transport.body});d.check(response.status()>=400);d.check(await d.counts()===before);});
    await d.scenario("compiled T3 fixture has no nonlocal requests",async()=>d.check(external.length===0));
  }finally{
    await context.close();await browser.close();
    if(child&&child.exitCode===null&&child.signalCode===null){const ended=once(child,"exit");child.kill("SIGTERM");const timer=setTimeout(()=>{if(child?.exitCode===null&&child.signalCode===null)child.kill("SIGKILL");},3000);await ended;clearTimeout(timer);}
  }
}

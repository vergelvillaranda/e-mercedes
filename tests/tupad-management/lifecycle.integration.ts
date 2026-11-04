import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq } from "drizzle-orm";
import * as foundation from "../../src/db/schema";
import { seedFoundation } from "../../src/db/seed";
import { resolveContext } from "../../src/lib/auth/policy";
import { createManagedTupadService } from "../../src/features/tupad/management/service";
import { createTupadLifecycleService } from "../../src/features/tupad/management/lifecycle.server";
import { createTupadReadRepository } from "../../src/features/tupad/management/read-repository";
import { tupadListQuery } from "../../src/features/tupad/management/read-model";
import { managedPersonalFields, TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";
import { readTupadNotifications, markNotificationReads } from "../../src/features/notifications/live.server";
import { createT3Disposable } from "./disposable";

async function main() {
  for(const key of Object.keys(process.env)) if(/DATABASE|SUPABASE|^PG/.test(key)) delete process.env[key];
  process.env.TUPAD_LIFECYCLE_ENABLED="true";
  const f=await createT3Disposable();
  const root=postgres({host:f.socket,database:f.database,username:"postgres",ssl:false,prepare:false,max:1,onnotice(){}});
  let client:ReturnType<typeof postgres>|undefined;let assertions=0;
  const check=(value:unknown)=>{assert.ok(value);assertions++;};
  try {
    const owner=drizzle(f.maintenance,{schema:foundation,logger:false});
    await f.maintenance.unsafe("CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY)");
    await migrate(owner,{migrationsFolder:"drizzle",migrationsSchema:"drizzle",migrationsTable:"__drizzle_migrations"});
    for(const file of ["src/features/tupad/persistence/migrations/0000_tupad_proposal.sql","src/features/tupad/management/migrations/0001_tupad_management_candidate.sql","src/features/tupad/management/migrations/0002_tupad_application_decisions_candidate.sql"])await f.maintenance.begin(tx=>tx.unsafe(readFileSync(file,"utf8")));
    await seedFoundation(owner);
    await root.unsafe(readFileSync("scripts/tupad-runtime-grants.sql","utf8"));
    await f.maintenance.begin(tx=>tx.unsafe(readFileSync("src/features/tupad/management/migrations/0004_tupad_applicant_lifecycle.sql","utf8")));
    const password=randomBytes(32).toString("hex");await root.unsafe(`ALTER ROLE epeso_tupad_runtime PASSWORD '${password}'`);
    client=postgres({host:f.socket,database:f.database,username:"epeso_tupad_runtime",password,ssl:false,prepare:false,max:2,onnotice(){}});
    const db=drizzle(client,{schema:foundation,logger:false});
    const ids:Record<string,string>={};const roles=await owner.select().from(foundation.roles);
    for(const [key,role,assigned,active] of [["admin","ADMIN",true,true],["super","SUPER_ADMIN",false,true],["staff","STAFF",true,true],["viewer","VIEWER",true,true],["unassigned","ADMIN",false,true],["disabled","ADMIN",true,false]] as const){
      ids[key]=randomUUID();await f.maintenance`INSERT INTO auth.users(id) VALUES(${ids[key]})`;
      await owner.insert(foundation.profiles).values({id:ids[key],fullName:`Synthetic ${key} operator`,username:`lifecycle_${key}`,roleId:roles.find(r=>r.key===role)!.id,accountStatus:active?"ACTIVE":"DISABLED"});
      if(assigned)await owner.insert(foundation.userProgramAssignments).values({userId:ids[key],programKey:"TUPAD"});
    }
    const ctx=async(key:string)=>{
      const [p]=await owner.select().from(foundation.profiles).where(eq(foundation.profiles.id,ids[key]));const role=roles.find(r=>r.id===p.roleId)!;
      const grants=await owner.select({key:foundation.permissions.key}).from(foundation.rolePermissions).innerJoin(foundation.permissions,eq(foundation.permissions.id,foundation.rolePermissions.permissionId)).where(eq(foundation.rolePermissions.roleId,role.id));
      const assigned=await owner.select().from(foundation.userProgramAssignments).where(eq(foundation.userProgramAssignments.userId,p.id));
      return resolveContext(p.id,p,role,grants.map(x=>x.key),assigned.map(x=>x.programKey));
    };
    const service=(key="admin")=>createManagedTupadService({db,getVerifiedUser:async()=>({id:ids[key]})});
    const trash=(key="admin")=>createTupadLifecycleService(db,async()=>({id:ids[key]}));
    const values={...Object.fromEntries(managedPersonalFields.map(f=>[f.name,""])),firstName:"Synthetic",lastName:"Applicant",tupadId:"FIXTURE-LIFECYCLE"};
    const create=async()=>{const r=await service().create({submissionId:randomUUID(),category:"Applicants",year:2026,batchId:TUPAD_SOURCE_BATCHES[0].id,values,duplicateReview:true});assert.ok(r.ok);return r.data;};
    const list=()=>db.transaction(tx=>createTupadReadRepository(tx).list(tupadListQuery.parse({directory:"Applicants"})),{accessMode:"read only"});
    const events=(id:string)=>f.maintenance`SELECT action,record_version FROM app.tupad_activity_events WHERE record_id=${id} ORDER BY record_version,created_at`;
    // Use a shared instant so the exact 72-hour CHECK remains true.
    const expireExactly=async(id:string)=>f.maintenance`UPDATE app.tupad_applicant_trash SET deleted_at=now()-interval '72 hours',expires_at=now() WHERE record_id=${id}`;
    const a=await create();check((await events(a.id)).map(e=>e.action).join()==="added");
    const edit=await service().update({id:a.id,expectedVersion:1,values:{...values,contact:"Synthetic correction"}});check(edit.ok);
    check((await events(a.id)).map(e=>e.action).join()==="added,updated");
    const countBefore=(await list()).total;
    for(const key of ["staff","viewer","unassigned","disabled"]){const denied=await trash(key)("archive",{id:a.id,expectedVersion:2});check(!denied.ok&&denied.error==="denied");}
    const deleted=await trash()("archive",{id:a.id,expectedVersion:2});assert.ok(deleted.ok);check(deleted.data.version===3);
    check((await list()).total===countBefore-1);
    const [deletedRow]=await f.maintenance`SELECT t.*,r.person_id,r.category,r.version,extract(epoch FROM(t.expires_at-t.deleted_at))::int AS seconds FROM app.tupad_applicant_trash t JOIN app.tupad_records r ON r.id=t.record_id WHERE t.record_id=${a.id}`;
    check(deletedRow.seconds===72*3600&&deletedRow.deleted_by===ids.admin&&deletedRow.category==="Applicants");
    check(await db.transaction(tx=>createTupadReadRepository(tx).get(a.id,"Applicants"))===null);
    check(!(await service().update({id:a.id,expectedVersion:3,values})).ok);
    check(!(await service("super").decide({id:a.id,expectedVersion:3,requestId:randomUUID(),action:"approve",reason:""})).ok);
    const deniedSql=async(statement:string)=>{await assert.rejects(()=>client!.unsafe(statement));assertions++;};
    await deniedSql(`UPDATE app.tupad_people SET contact='forbidden' WHERE id='${deletedRow.person_id}'`);
    await deniedSql(`DELETE FROM app.tupad_records WHERE id='${a.id}'`);
    await deniedSql(`UPDATE app.tupad_activity_events SET action='added'`);
    await deniedSql(`INSERT INTO app.tupad_purge_approvals(record_id,approved_by,retention_until,rule_reference,legal_hold) VALUES('${a.id}','${ids.admin}',now(),'FORGED',false)`);
    check(!(await trash()("archive",{id:a.id,expectedVersion:3})).ok);
    check(!(await trash("staff")("restore",{id:a.id,expectedVersion:3})).ok);
    const restored=await trash()("restore",{id:a.id,expectedVersion:3});assert.ok(restored.ok);check(restored.data.version===4);
    check((await list()).total===countBefore);
    const detail=await db.transaction(tx=>createTupadReadRepository(tx).get(a.id,"Applicants"));check(detail?.contact==="Synthetic correction");
    check((await events(a.id)).map(e=>e.action).join()==="added,updated,deleted,restored");
    const again=await trash()("archive",{id:a.id,expectedVersion:4});check(again.ok);
    await expireExactly(a.id);check(!(await trash()("restore",{id:a.id,expectedVersion:5})).ok);
    const held=await client`SELECT * FROM app.tupad_process_expired_applicants(100)`;check(held[0].held===1&&held[0].permanently_deleted===0);
    // Owner-only synthetic retention approval; none is created in hosted databases.
    await f.maintenance`INSERT INTO app.tupad_purge_approvals(record_id,approved_by,retention_until,rule_reference,legal_hold) VALUES(${a.id},${ids.admin},now(),'SYNTHETIC APPROVED RULE',false)`;
    await f.maintenance`UPDATE app.tupad_purge_approvals SET legal_hold=true WHERE record_id=${a.id}`;
    check((await client`SELECT * FROM app.tupad_process_expired_applicants(100)`)[0].permanently_deleted===0);
    await f.maintenance`UPDATE app.tupad_purge_approvals SET legal_hold=false WHERE record_id=${a.id}`;
    const purge=await client`SELECT * FROM app.tupad_process_expired_applicants(100)`;check(purge[0].permanently_deleted===1);
    check((await f.maintenance`SELECT 1 FROM app.tupad_records WHERE id=${a.id}`).length===0);
    check((await events(a.id)).at(-1)?.action==="permanently_deleted");
    check((await f.maintenance`SELECT 1 FROM app.audit_logs WHERE entity_id=${a.id} AND action='DELETE'`).length===1);
    const replay=await client`SELECT * FROM app.tupad_process_expired_applicants(100)`;check(replay[0].permanently_deleted===0);
    // Decision history remains immutable and prevents physical deletion.
    const b=await create();let v=1;
    for(const action of ["approve","reopen","not_approve"] as const){const r=await service("super").decide({id:b.id,expectedVersion:v,requestId:randomUUID(),action,reason:"Synthetic review"});assert.ok(r.ok);v=r.data.version;}
    check((await events(b.id)).map(e=>e.action).join()==="added,approved,reopened,rejected");
    const bd=await trash()("archive",{id:b.id,expectedVersion:v});check(bd.ok);await expireExactly(b.id);
    await f.maintenance`INSERT INTO app.tupad_purge_approvals(record_id,approved_by,retention_until,rule_reference,legal_hold) VALUES(${b.id},${ids.admin},now(),'SYNTHETIC APPROVED RULE',false)`;
    check((await client`SELECT * FROM app.tupad_process_expired_applicants(100)`)[0].permanently_deleted===0);
    check((await f.maintenance`SELECT 1 FROM app.tupad_application_decisions WHERE record_id=${b.id}`).length===3);
    // A held older record cannot starve a later eligible purge when the batch is one.
    const c=await create();check((await trash()("archive",{id:c.id,expectedVersion:1})).ok);await expireExactly(c.id);
    await f.maintenance`INSERT INTO app.tupad_purge_approvals(record_id,approved_by,retention_until,rule_reference,legal_hold) VALUES(${c.id},${ids.admin},now(),'SYNTHETIC APPROVED RULE',false)`;
    check((await client`SELECT * FROM app.tupad_process_expired_applicants(1)`)[0].permanently_deleted===1);
    const concurrent=await create();
    const contenders=await Promise.all([trash()("archive",{id:concurrent.id,expectedVersion:1}),trash()("archive",{id:concurrent.id,expectedVersion:1})]);
    check(contenders.filter(r=>r.ok).length===1);
    check((await events(concurrent.id)).filter(e=>e.action==='deleted').length===1);
    const adminContext=await ctx("admin"),viewerContext=await ctx("viewer"),unassignedContext=await ctx("unassigned");
    const feed=await db.transaction(tx=>readTupadNotifications(tx,adminContext));check(feed.some(e=>e.event==="deleted")&&feed.some(e=>e.event==="permanently_deleted"));
    const viewerFeed=await db.transaction(tx=>readTupadNotifications(tx,viewerContext));check(viewerFeed.length>0&&viewerFeed.every(e=>!["deleted","restored","permanently_deleted"].includes(e.event)));
    check((await db.transaction(tx=>readTupadNotifications(tx,unassignedContext))).length===0);
    await assert.rejects(()=>db.transaction(tx=>markNotificationReads(tx,unassignedContext,[feed[0].id])));assertions++;
    check(!JSON.stringify(feed).includes('Synthetic correction')&&!JSON.stringify(feed).includes('FIXTURE-LIFECYCLE'));
    const readId=feed[0].id;await db.transaction(tx=>markNotificationReads(tx,adminContext,[readId,readId]));await db.transaction(tx=>markNotificationReads(tx,adminContext,[readId]));
    check((await db.transaction(tx=>readTupadNotifications(tx,adminContext))).find(e=>e.id===readId)?.unread===false);
    check((await db.transaction(tx=>readTupadNotifications(tx,viewerContext))).every(e=>e.unread));
    // Audit refusal rolls back the entire soft-delete transaction and its notification.
    const rollback=await create();await f.maintenance.unsafe("CREATE FUNCTION app.fixture_lifecycle_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture refusal' USING ERRCODE='42501'; END; $$;CREATE TRIGGER fixture_lifecycle_audit_failure BEFORE INSERT ON app.audit_logs FOR EACH ROW WHEN (NEW.action='ARCHIVE') EXECUTE FUNCTION app.fixture_lifecycle_audit_failure()");
    check(!(await trash()("archive",{id:rollback.id,expectedVersion:1})).ok);
    check((await f.maintenance`SELECT 1 FROM app.tupad_applicant_trash WHERE record_id=${rollback.id}`).length===0);
    check((await events(rollback.id)).map(e=>e.action).join()==="added");
    await f.maintenance.unsafe("DROP TRIGGER fixture_lifecycle_audit_failure ON app.audit_logs");
    const restoreRollback=await create();check((await trash()("archive",{id:restoreRollback.id,expectedVersion:1})).ok);
    await f.maintenance.unsafe("CREATE TRIGGER fixture_lifecycle_restore_failure BEFORE INSERT ON app.audit_logs FOR EACH ROW WHEN (NEW.action='RESTORE') EXECUTE FUNCTION app.fixture_lifecycle_audit_failure()");
    check(!(await trash()("restore",{id:restoreRollback.id,expectedVersion:2})).ok);
    check((await f.maintenance`SELECT 1 FROM app.tupad_applicant_trash WHERE record_id=${restoreRollback.id} AND restored_at IS NULL`).length===1);
    check((await events(restoreRollback.id)).map(e=>e.action).join()==='added,deleted');
    await f.maintenance.unsafe("DROP TRIGGER fixture_lifecycle_restore_failure ON app.audit_logs");
    // Historical and approved beneficiary classifications cannot enter Trash.
    const approved=await create();check((await service("super").decide({id:approved.id,expectedVersion:1,requestId:randomUUID(),action:"approve",reason:""})).ok);
    check(!(await trash()("archive",{id:approved.id,expectedVersion:2})).ok);
    const historic=randomUUID(),person=randomUUID(),run=randomUUID();
    await f.maintenance`INSERT INTO app.tupad_people(id,first_name,last_name,created_by) VALUES(${person},'Synthetic','Historical',${ids.admin})`;
    await f.maintenance`INSERT INTO app.tupad_import_runs(id,manifest_digest,records,warnings,actor_id) VALUES(${run},${randomBytes(32).toString('hex')},1,0,${ids.admin})`;
    await f.maintenance`INSERT INTO app.tupad_records(id,person_id,batch_id,year,category,participation_kind,source_file,source_sheet,source_row,source_artifact_sha256,import_run_id,validation_disposition,created_by,updated_by)
      VALUES(${historic},${person},${TUPAD_SOURCE_BATCHES[0].id},2026,'Beneficiaries','HISTORICAL_REGISTRY','synthetic.xlsx','Synthetic',1,${'a'.repeat(64)},${run},'valid',${ids.admin},${ids.admin})`;
    check(!(await trash()("archive",{id:historic,expectedVersion:1})).ok);
    check((await f.maintenance`SELECT participation_kind FROM app.tupad_records WHERE id=${historic}`)[0].participation_kind==='HISTORICAL_REGISTRY');
    // Use a manual beneficiary too: the SQL boundary rejects category, independently of UI.
    const beneficiary=await create();await f.maintenance`UPDATE app.tupad_records SET category='Beneficiaries',application_decision=NULL WHERE id=${beneficiary.id}`;
    check(!(await trash()("archive",{id:beneficiary.id,expectedVersion:2})).ok);
    const [rights]=await client`SELECT has_table_privilege(current_user,'app.tupad_records','DELETE') AS records,has_table_privilege(current_user,'app.tupad_people','DELETE') AS people`;
    check(!rights.records&&!rights.people);
    console.info(JSON.stringify({isolated:true,hostedAccess:false,assertions,deleteRestore:true,expiryAndRetention:true,permissions:true,notifications:true,readState:true,auditRollback:true,historyPreserved:true,noRuntimeDeleteGrant:true}));
  } finally {if(client)await client.end({timeout:2});await root.end({timeout:2});await f.cleanup();}
}
main().catch(error=>{console.error(JSON.stringify({test:"isolated lifecycle",failed:true,error:error instanceof assert.AssertionError?error.message.slice(0,600):"Database fixture failed; sensitive details withheld",code:typeof error?.code==="string"&&/^[A-Z0-9_]{1,30}$/.test(error.code)?error.code:undefined}));process.exitCode=1;});

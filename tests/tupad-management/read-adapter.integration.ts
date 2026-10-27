import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import * as foundation from "../../src/db/schema";
import { createIsolatedTupadReader } from "../../src/features/tupad/management/read-adapter";
import { createManagedTupadService } from "../../src/features/tupad/management/service";
import { managedPersonalFields, TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";
import { PRIVATE_IMPORT_RIGHTS } from "../../src/features/tupad/management/private-import-gate";
import { tupadRuntimeGrantSql } from "../../src/features/tupad/management/runtime-privileges";
import { tupadTempResolutionPlan } from "../../src/features/tupad/management/activation-plan";
import type { PersistenceResult } from "../../src/features/tupad/persistence/errors";
import type { createT3Disposable } from "./disposable";

/** Shares the already-attested T5 container and imported SYNTHETIC rows. No
 * hosted connection, original-source reader, browser or authentication provider. */
export async function runTupadReadAdapterChecks({fixture,ids,roles,scenario,check}:{fixture:Awaited<ReturnType<typeof createT3Disposable>>;ids:Record<string,string>;roles:Record<string,string>;scenario:(name:string,run:()=>Promise<void>)=>Promise<void>;check:(value:unknown)=>void}){
  const {maintenance,runtimeA,runtime,bootstrap}=fixture;
  const quote=(name:string)=>{if(!/^[a-z_][a-z0-9_]*$/.test(name))throw Error('FIXTURE_IDENTIFIER_REFUSED');return '"'+name+'"';};
  const target={kind:'disposable' as const,database:fixture.database,role:runtime,socket:fixture.socket};
  // Change only this task's synthetic login from importer to ordinary runtime.
  for(const [table,matrix]of Object.entries(PRIVATE_IMPORT_RIGHTS))for(const [permission,columns]of Object.entries(matrix))await maintenance.unsafe(`REVOKE ${permission.toUpperCase()} (${columns.map(quote).join(',')}) ON ${table.split('.').map(quote).join('.')} FROM ${quote(runtime)}`);
  await maintenance.unsafe(`REVOKE USAGE ON SCHEMA drizzle FROM ${quote(runtime)}`);
  await maintenance.unsafe(tupadRuntimeGrantSql(runtime));
  const read=(actor='SUPER_ADMIN',client=runtimeA)=>createIsolatedTupadReader({client,target,root:process.cwd(),getVerifiedUser:async()=>({id:ids[actor]})});
  const success=<T>(result:PersistenceResult<T>):T=>{if(!result.ok)throw Object.assign(Error('SYNTHETIC_READER_REFUSED'),{code:result.error});check(true);return result.data;};
  const deny=(result:{ok:boolean;error?:string},error='denied')=>check(!result.ok&&result.error===error);
  const counts=async()=>JSON.stringify((await maintenance`SELECT (SELECT count(*)::int FROM app.tupad_records) AS records,(SELECT count(*)::int FROM app.tupad_people) AS people,(SELECT count(*)::int FROM app.audit_logs) AS audit,(SELECT count(*)::int FROM app.tupad_private_import_rows) AS private_rows`)[0]);

  await scenario('normalized runtime lists imported Beneficiaries and Applicants with minimized DTOs',async()=>{
    const before=await counts(),beneficiaries=success(await read().list({directory:'Beneficiaries',pageSize:50})),applicants=success(await read().list({directory:'Applicants',pageSize:50}));
    check(beneficiaries.total===29&&applicants.total===28&&beneficiaries.rows.length===29);
    check([...beneficiaries.rows,...applicants.rows].every(row=>row.applicationDecision===null&&row.workflowStatus===null));
    for(const row of [...beneficiaries.rows,...applicants.rows])for(const key of ['birthdate','contact','sourceFile','sourceRow','sourceArtifactSha256','importRunId','createdBy','dependent','dailyWage','totalAmount'])check(!(key in row));
    check(new Set(beneficiaries.rows.map(row=>row.batchLabel)).size===4);check(await counts()===before);
  });
  await scenario('literal search, directory/year/batch/status filtering and stable bounded pagination',async()=>{
    const first=success(await read().list({directory:'Applicants',page:1,pageSize:10,sort:'fullName'})),second=success(await read().list({directory:'Applicants',page:2,pageSize:10,sort:'fullName'})),again=success(await read().list({directory:'Applicants',page:1,pageSize:10,sort:'fullName'}));
    check(first.rows.length===10&&second.rows.length===10&&first.total===28);
    check(JSON.stringify(first.rows.map(row=>row.id))===JSON.stringify(again.rows.map(row=>row.id)));
    check(!first.rows.some(row=>second.rows.some(other=>row.id===other.id)));
    const historical=success(await read().list({directory:'Beneficiaries',year:2024,batchId:TUPAD_SOURCE_BATCHES[2].id,decision:'unrecorded',search:'   Fictional   Historical '}));check(historical.total===1);
    for(const search of ['%','_','\\',"' OR true --",'00012345678'])check(success(await read().list({directory:'Beneficiaries',search})).total===0);
    check(success(await read().list({directory:'Beneficiaries',workflowStatus:'Released'})).total===0);
    check(success(await read().list({directory:'Beneficiaries',page:9999})).rows.length===0);
  });
  await scenario('authorized details retain exact provenance, dates and money without invented history',async()=>{
    const [historical]=await maintenance`SELECT id FROM app.tupad_records WHERE source_sheet='2024 ' LIMIT 1`;
    const record=success(await read().get({id:historical.id,directory:'Beneficiaries'}));
    check(record.sourceSheet==='2024 '&&record.sourceRow===2&&record.sourceFile==='2024and2025_fromDOLE.xlsx');
    check(record.birthdate==='1990-01-15'&&record.daysWorked===null&&record.dailyWage===null&&record.totalAmount===null&&record.applicationDecision===null&&record.paymentStatus===null&&record.decisionHistory.length===0);
    check(!('sourceArtifactSha256' in record)&&!('dependent' in record)&&!('createdBy' in record));
    const [payroll]=await maintenance`SELECT id FROM app.tupad_records WHERE daily_wage IS NOT NULL LIMIT 1`;
    const wage=success(await read().get({id:payroll.id,directory:'Beneficiaries'}));check(wage.dailyWage==='570.25'&&wage.totalAmount==='5702.50');
    const [applicant]=await maintenance`SELECT id FROM app.tupad_records WHERE participation_kind='DIDNT_WORK' LIMIT 1`;
    const source=success(await read().get({id:applicant.id,directory:'Applicants'}));check(source.participationKind==='DIDNT_WORK'&&source.applicationDecision===null);
  });
  await scenario('disabled/missing accounts, revoked grants and other-program assignments disclose no rows or counts',async()=>{
    const before=await counts();
    for(const actor of ['DISABLED','MISSING']){
      const reader=actor==='MISSING'?createIsolatedTupadReader({client:runtimeA,target,root:process.cwd(),getVerifiedUser:async()=>({id:randomUUID()})}):read(actor);
      const result=await reader.list({directory:'Beneficiaries'});deny(result);check(JSON.stringify(result)==='{"ok":false,"error":"denied"}');
    }
    check(success(await read('STAFF').list({directory:'Applicants'})).total===28);
    await maintenance`DELETE FROM app.user_program_assignments WHERE user_id=${ids.STAFF} AND program_key='TUPAD'`;
    await maintenance`INSERT INTO app.user_program_assignments(user_id,program_key) VALUES (${ids.STAFF},'SPES')`;
    try{deny(await read('STAFF').list({directory:'Beneficiaries'}));}finally{await maintenance`DELETE FROM app.user_program_assignments WHERE user_id=${ids.STAFF} AND program_key='SPES'`;await maintenance`INSERT INTO app.user_program_assignments(user_id,program_key) VALUES (${ids.STAFF},'TUPAD')`;}
    const [permission]=await maintenance`SELECT id FROM app.permissions WHERE key='tupad.view'`;
    await maintenance`DELETE FROM app.role_permissions WHERE role_id=${roles.STAFF} AND permission_id=${permission.id}`;
    try{deny(await read('STAFF').list({directory:'Applicants'}));}finally{await maintenance`INSERT INTO app.role_permissions(role_id,permission_id) VALUES (${roles.STAFF},${permission.id})`;}
    check(await counts()===before);
  });
  await scenario('invalid, nonexistent and cross-directory identifiers return fixed safe errors',async()=>{
    const before=await counts();deny(await read().get({id:'not-a-uuid',directory:'Applicants'}),'validation');
    deny(await read().list({directory:'Applicants',actorId:ids.SUPER_ADMIN}),'validation');
    deny(await read().get({id:randomUUID(),directory:'Applicants'}),'not_found');
    const [row]=await maintenance`SELECT id FROM app.tupad_records WHERE category='Beneficiaries' LIMIT 1`;
    deny(await read().get({id:row.id,directory:'Applicants'}),'not_found');
    deny(await read('SUPER_ADMIN',maintenance).list({directory:'Applicants'}),'unavailable');check(await counts()===before);
  });
  await scenario('runtime cannot access private import/audit/Auth data or forge source writes',async()=>{
    for(const query of ['SELECT * FROM app.tupad_import_review_events','SELECT * FROM app.tupad_private_import_rows','SELECT * FROM drizzle.__drizzle_migrations','SELECT * FROM app.audit_logs','SELECT * FROM auth.users','SELECT * FROM app.tupad_participations','SELECT source_artifact_sha256 FROM app.tupad_records','UPDATE app.tupad_records SET source_sheet=\'forged\'','TRUNCATE app.tupad_records']){
      let denied=false;try{await runtimeA.begin(tx=>tx.unsafe(query));}catch(error){denied=(error as {code?:string}).code==='42501';}check(denied);
    }
    const [sequence]=await maintenance`SELECT count(*)::int AS n FROM pg_class WHERE CASE WHEN relkind='S' THEN has_sequence_privilege(${runtime},oid,'USAGE,SELECT,UPDATE') ELSE false END`;check(sequence.n===0);
  });
  await scenario('PUBLIC TEMP is rejected until a dependency-approved TEMP-only proposal preserves service rights and CONNECT',async()=>{
    const service='t5_service_'+runtime.slice(-10);
    await bootstrap.unsafe(`CREATE ROLE ${quote(service)} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT`);
    await maintenance.unsafe(`GRANT CONNECT,TEMPORARY ON DATABASE ${quote(fixture.database)} TO PUBLIC`);
    deny(await read().list({directory:'Beneficiaries'}),'unavailable');
    await maintenance.unsafe(`REVOKE TEMPORARY ON DATABASE ${quote(fixture.database)} FROM ${quote(runtime)}`);
    const [stillInherited]=await maintenance`SELECT has_database_privilege(${runtime},current_database(),'TEMP') AS temp`;check(stillInherited.temp);
    const proposal=tupadTempResolutionPlan({database:fixture.database,runtimeRole:runtime,verifiedTempDependents:[service],dependencyOwnershipVerified:true});
    await maintenance.begin(tx=>tx.unsafe(proposal.sql));
    const [effective]=await maintenance`SELECT has_database_privilege(${runtime},current_database(),'CONNECT') AS connect,has_database_privilege(${runtime},current_database(),'TEMP') AS temp,has_database_privilege(${service},current_database(),'TEMP') AS service`;
    check(effective.connect&&!effective.temp&&effective.service);check(success(await read().list({directory:'Beneficiaries'})).total===29);
  });
  await scenario('missing/elevated runtime privileges fail closed on every read and never expose diagnostics',async()=>{
    const before=await counts();
    await maintenance.unsafe(`REVOKE SELECT(contact) ON app.tupad_people FROM ${quote(runtime)}`);
    try{deny(await read().list({directory:'Applicants'}),'unavailable');}finally{await maintenance.unsafe(`GRANT SELECT(contact) ON app.tupad_people TO ${quote(runtime)}`);}
    await maintenance.unsafe(`GRANT SELECT ON app.tupad_import_review_events TO ${quote(runtime)}`);
    try{const result=await read().list({directory:'Applicants'});deny(result,'unavailable');check(JSON.stringify(result)==='{"ok":false,"error":"unavailable"}');}finally{await maintenance.unsafe(`REVOKE SELECT ON app.tupad_import_review_events FROM ${quote(runtime)}`);}
    check(await counts()===before);
  });
  await scenario('complete runtime matrix preserves manual registration, audited decisions, concurrency and directory projections',async()=>{
    const service=createManagedTupadService({db:drizzle(runtimeA,{schema:foundation,logger:false}),getVerifiedUser:async()=>({id:ids.SUPER_ADMIN})});
    const values={...Object.fromEntries(managedPersonalFields.map(field=>[field.name,''])),firstName:'Fictional %_ Literal',lastName:'Reader Example',tupadId:'SYNTHETIC-READER',totalAmount:'0.01'};
    const created=success(await service.create({submissionId:randomUUID(),category:'Applicants',year:2026,batchId:TUPAD_SOURCE_BATCHES[0].id,values,duplicateReview:true}));
    const before=success(await read().get({id:created.id,directory:'Applicants'}));check(before.applicationDecision==='Pending Review'&&before.sourceFile===null&&before.totalAmount==='0.01');
    const input={id:created.id,expectedVersion:1,requestId:randomUUID(),action:'approve',reason:'Synthetic reason only'};
    const approved=success(await service.decide(input));check(approved.version===2);
    deny(await read().get({id:created.id,directory:'Applicants'}),'not_found');
    const after=success(await read().get({id:created.id,directory:'Beneficiaries'}));check(after.category==='Applicants'&&after.applicationDecision==='Approved'&&after.workflowStatus==='Pending'&&after.paymentStatus===null&&after.totalAmount==='0.01'&&after.decisionHistory.length===1);
    check(after.decisionHistory[0].reason==='Synthetic reason only'&&!('actorId' in after.decisionHistory[0]));
    check(success(await read().list({directory:'Beneficiaries',search:'%_'})).total===1);
    deny(await service.edit({id:created.id,expectedVersion:1,workflowStatus:'Pending'}),'conflict');
    success(await service.edit({id:created.id,expectedVersion:2,workflowStatus:'Pending'}));
    success(await service.decide({...input,expectedVersion:3,requestId:randomUUID(),action:'reopen',reason:'Synthetic reconsideration'}));
    const reopened=success(await read().get({id:created.id,directory:'Applicants'}));check(reopened.applicationDecision==='Pending Review'&&reopened.decisionHistory.length===2);
  });
}

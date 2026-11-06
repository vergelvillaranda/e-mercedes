import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import postgres from "postgres";

type Cell={value:string;type:string;formula:string|null;style:string|null};
type Book={file:string;sha256:string;sheets:{name:string;rows:{row:number;cells:Record<string,Cell>}[]}[]};
export function prepareSpesImport(books:Book[]) {
 const rows:Record<string,unknown>[]=[];const skipped:Record<string,number>={};const footers:{file:string;sheet:string;row:number}[]=[];
 for(const [index,book] of books.entries())for(const sheet of book.sheets){
  const header=sheet.rows.find(r=>r.row===1)?.cells;
  if(header?.B?.value.trim().toUpperCase()!=='NAME'||(index===1&&header.I?.value.trim().toUpperCase()!=='SCHOOL'))throw new Error('SOURCE_HEADERS_REQUIRE_REVIEW');
  for(const row of sheet.rows){
   const cell=(col:string)=>(row.cells[col]?.value??'').trim();
   if(row.row===1)continue;
   const name=cell('B');if(!name){skipped[book.file]=(skipped[book.file]??0)+1;continue;}
   if(index===1&&!cell('A')&&/^TOTAL SPES APPLICANTS:\s*\d+$/i.test(name)){footers.push({file:book.file,sheet:sheet.name,row:row.row});continue;}
   if(!/^\d+$/.test(cell('A')))throw new Error('UNEXPECTED_NAMED_ROW');
   const year=index===0?Number(sheet.name.match(/^20\d{2}/)?.[0]):2026;
   if(!year||year<2022||year>2026)throw new Error('UNRECOGNIZED_SOURCE_YEAR');
   rows.push({studentName:name,programYear:year,directory:index===0?'Beneficiaries':'Applicants',applicationStatus:index===0?null:'Applied',
    school:index===1?cell('I')||null:null,barangay:index===0?cell('C')||null:null,address:index===1?cell('E')||null:null,
    gender:index===1?cell('C')||null:null,age:index===1?cell('D')||null:null,contact:index===1?cell('F')||null:null,
    yearLevel:index===1?cell('G')||null:null,course:index===1?cell('H')||null:null,parentsOccupation:index===1?cell('J')||null:null,
    parentsIncome:index===1?cell('K')||null:null,familyAbroad:index===1?cell('L')||null:null,
    sourceFile:book.file,sourceSha256:book.sha256,sourceSheet:sheet.name,sourceRow:row.row,sourceNumber:cell('A'),sourceData:row.cells});
  }
 }
 const normalized=(name:string)=>name.normalize('NFKC').toLocaleUpperCase('en').replace(/[^\p{L}\p{N}\s]/gu,' ').split(/\s+/).filter(Boolean).sort().join(' ');
 const names=new Map<string,typeof rows>();for(const row of rows){const key=normalized(String(row.studentName));names.set(key,[...(names.get(key)??[]),row]);}
 const duplicates=[...names.values()].filter(group=>group.length>1).map(group=>group.map(r=>({file:r.sourceFile,sheet:r.sourceSheet,row:r.sourceRow,year:r.programYear,directory:r.directory})));
 for(const group of names.values())if(group.length>1)for(const row of group)row.needsReview=true;
 return {rows,duplicates,skipped,footers};
}

async function main(){
 const args=process.argv.slice(2);const paths=args.filter(a=>!a.startsWith('--'));
 if(paths.length!==2)throw new Error('TWO_XLSX_PATHS_REQUIRED');
 const {stdout}=await promisify(execFile)('python3',['scripts/lib/spes_read_workbooks.py',...paths],{maxBuffer:16*1024*1024});
 const books=JSON.parse(stdout) as Book[];
 const prepared=prepareSpesImport(books);
 const counts={beneficiaries:prepared.rows.filter(r=>r.directory==='Beneficiaries').length,applicants:prepared.rows.filter(r=>r.directory==='Applicants').length};
 const cross=prepared.duplicates.filter(g=>new Set(g.map(r=>r.directory)).size>1);
 const missingApplicantFields=Object.fromEntries(['school','course','yearLevel','contact','gender','age','address','parentsOccupation','parentsIncome','familyAbroad'].map(key=>[key,prepared.rows.filter(r=>r.directory==='Applicants'&&!r[key]).length]));
 const report={counts,potentialDuplicateGroups:prepared.duplicates.length,crossWorkbookDuplicateGroups:cross.length,duplicateRows:prepared.duplicates.reduce((n,g)=>n+g.length,0),missingApplicantFields,skippedUnnamedRows:prepared.skipped,excludedAggregateFooters:prepared.footers,historicalStatus:'Not recorded',applicantStatus:'Applied'};
 console.log(JSON.stringify(report));
 if(!args.includes('--apply-development'))return;
 if(prepared.duplicates.length&&!args.includes('--acknowledge-separate-participations'))throw new Error('DUPLICATE_REVIEW_REQUIRED');
 if(counts.beneficiaries!==327||counts.applicants!==426)throw new Error('SOURCE_COUNTS_REQUIRE_REVIEW');
 loadEnvConfig(process.cwd(),true,{info(){},error(){}});
 if(process.env.APP_DATABASE_SCHEMA!=='app_staging'||process.env.VERCEL_ENV==='production')throw new Error('DEVELOPMENT_ONLY');
 const {readDatabaseEnvironment}=await import('../src/db/environment');
 const cfg=readDatabaseEnvironment({...process.env,DATABASE_MIGRATION_URL:process.env.SPES_IMPORT_DATABASE_URL},'administration');
 const client=postgres(cfg.connectionUrl,{ssl:cfg.ssl,prepare:false,fetch_types:false,max:1,connect_timeout:10,onnotice(){}});
 try {
 const result=await client.begin(async tx=>{
  await tx`SET LOCAL lock_timeout='10s'`;
  const [actor]=await tx`SELECT id FROM app_staging.profiles WHERE username='staging_qa_admin' AND account_status='ACTIVE'`;
  if(!actor)throw new Error('VERIFIED_OPERATOR_REQUIRED');
  let inserted=0,existing=0;const pending:Record<string,unknown>[]=[];
  const priorRows=await tx`SELECT source_file,source_sheet,source_row,source_sha256 FROM app_staging.spes_applications WHERE source_sha256 IS NOT NULL`;
  for(const row of prepared.rows){
   const prior=priorRows.filter(p=>p.source_file===row.sourceFile&&p.source_sheet===row.sourceSheet&&p.source_row===row.sourceRow);
   if(prior.some(p=>p.source_sha256!==row.sourceSha256))throw new Error('CHANGED_SOURCE_REQUIRES_REVIEW');
   const signature=createHash('sha256').update(`${row.sourceSha256}:${row.sourceSheet}:${row.sourceRow}`).digest('hex');
   const submission=`${signature.slice(0,8)}-${signature.slice(8,12)}-4${signature.slice(13,16)}-a${signature.slice(17,20)}-${signature.slice(20,32)}`;
   const mapped=Object.fromEntries(Object.entries(row).map(([key,value])=>[key.replace(/[A-Z]/g,c=>'_'+c.toLowerCase()),value]));
   mapped.submission_id=submission;mapped.created_by=actor.id;mapped.updated_by=actor.id;
   mapped.source_data=JSON.stringify(row.sourceData);mapped.needs_review=Boolean(row.needsReview);pending.push(mapped);
  }
  for(let i=0;i<pending.length;i+=100){
   const insertedRows=await tx`INSERT INTO app_staging.spes_applications ${tx(pending.slice(i,i+100))} ON CONFLICT(source_sha256,source_sheet,source_row) DO NOTHING RETURNING id`;
   inserted+=insertedRows.length;existing+=Math.min(100,pending.length-i)-insertedRows.length;
  }
  await tx`INSERT INTO app_staging.audit_logs(actor_kind,actor_user_id,action,entity_type,metadata) VALUES('USER',${actor.id},'CREATE','spes_import',${tx.json({source:'approved_spes_import',inserted,existing})})`;
  return {inserted,alreadyImported:existing};
 });console.log(JSON.stringify({developmentOnly:true,...result}));
 }finally{await client.end({timeout:2});}
}
if(process.argv[1]?.endsWith('spes-import.ts'))main().catch((error)=>{console.error(JSON.stringify({imported:false,error:/^[A-Z_]{3,60}$/.test(error.message??'')?error.message:'SPES_IMPORT_REFUSED'}));process.exitCode=1;});

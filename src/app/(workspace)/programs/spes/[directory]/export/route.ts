import {requireActiveProfile} from "@/lib/auth/server";
import {assertProgramAccess,AccessError} from "@/lib/auth/policy";
import {requireTupadActionOrigin} from "@/features/tupad/persistence/action-origin";
import {withSpesRead} from "@/features/spes/persistence/insights.server";
import {createSpesRepository} from "@/features/spes/persistence/repository";
import {listSchema} from "@/features/spes/persistence/validation";
import {directoryCsv,directoryXlsx,type ExportCell} from "@/features/exports/encode";
import {reportingPeriod} from "@/features/dashboard/dates";
import {spesDirectoryPdf} from "@/features/exports/spes-pdf";
export const runtime="nodejs";
export const dynamic='force-dynamic';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
export async function POST(request:Request,{params}:{params:Promise<{directory:string}>}){
 const started=performance.now();
 try{
  await requireTupadActionOrigin();const context=await requireActiveProfile(),p=await params;
  if(!['applicants','beneficiaries'].includes(p.directory))return Response.json({error:'Invalid directory'},{status:400,headers});
  const program='SPES',directory=p.directory==='applicants'?'Applicants':'Beneficiaries';
  assertProgramAccess(context,program,'spes.view');assertProgramAccess(context,program,'spes.export');
  const authorized=performance.now();
  const input=await request.json();if(!['csv','xlsx','pdf'].includes(input.format)||typeof input.query!=='object'||input.query===null)throw Error('INVALID_EXPORT');
  const rows:ExportCell[][]=[];
  const add=(row:ExportCell[])=>{if(rows.length>20000)throw Error('EXPORT_LIMIT');rows.push(row);};
   const query=listSchema.parse({...input.query,directory,page:1,pageSize:50});
   add(['Record ID','Student Name','Directory','Program Year','Status','School','Course','Year Level','Gender','Age','Barangay','Assigned Employer','Allowance','Source File','Source Sheet','Source Row']);
   await withSpesRead(async tx=>{const repo=createSpesRepository(tx);for(let page=1;;page++){if(request.signal.aborted)throw Error('CANCELLED');const result=await repo.list({...query,page,pageSize:50});for(const r of result.rows)add([r.id,r.studentName,r.directory,r.programYear,r.applicationStatus??'Not recorded',r.school,r.course,r.yearLevel,r.gender,r.age,r.barangay,r.assignedEmployer,r.allowance,r.sourceFile,r.sourceSheet,r.sourceRow]);if(result.rows.length<50)break;}});
  const fetched=performance.now();
  const today=reportingPeriod().today;
  const filename=`${program}_${directory}_${today}.${input.format}`,body=input.format==='pdf'?await spesDirectoryPdf(rows,directory,today):input.format==='csv'?Buffer.from(directoryCsv(rows)):directoryXlsx(rows);
  const encoded=performance.now();
  if(body.byteLength>20*1024*1024)throw Error('EXPORT_LIMIT');
  return new Response(new Uint8Array(body),{headers:{...headers,'X-Export-Records':String(rows.length-1),'Server-Timing':`auth;dur=${(authorized-started).toFixed(1)}, fetch;dur=${(fetched-authorized).toFixed(1)}, encode;dur=${(encoded-fetched).toFixed(1)}`,'Content-Type':input.format==='pdf'?'application/pdf':input.format==='csv'?'text/csv; charset=utf-8':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="${filename}"`}});
 }catch(error){const status=error instanceof AccessError?error.reason==='unauthenticated'?401:403:400;return Response.json({error:'Export unavailable. Check filters and export permissions, or narrow the selection.'},{status,headers});}
}

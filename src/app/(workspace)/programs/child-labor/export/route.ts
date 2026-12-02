import {z} from 'zod';
import {requireActiveProfile} from '@/lib/auth/server';
import {exportChildLabor} from '@/features/child-labor/service.server';
import {childLaborQuery} from '@/features/child-labor/model';
import {directoryCsv,directoryXlsx,type ExportCell} from '@/features/exports/encode';
import {directoryPdf} from '@/features/exports/directory-pdf';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
export async function POST(request:Request){const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};try{const origin=request.headers.get('origin');if(origin!==new URL(request.url).origin)return Response.json({error:'Denied'},{status:403,headers});const context=await requireActiveProfile();const input=z.strictObject({format:z.enum(['csv','xlsx','pdf']),query:childLaborQuery}).parse(await request.json());const rows=await exportChildLabor(context,input.query),summary=new URL(request.url).searchParams.get('summary')==='1';if(rows.length>20000)throw Error('EXPORT_LIMIT');let cells:ExportCell[][];
 if(summary){cells=[['Measure','Value'],['Filtered entries',rows.length],['Active entries',rows.filter(r=>!r.deletedAt).length],['Archived entries',rows.filter(r=>!!r.deletedAt).length]];for(const field of ['gender','barangay','natureOfWork'] as const){const counts=new Map<string,number>();for(const row of rows){const value=row[field]??'Not recorded';counts.set(value,(counts.get(value)??0)+1);}cells.push([field,'Entries']);for(const [label,count]of [...counts].sort(([a],[b])=>a.localeCompare(b)))cells.push([label,count]);}}
 else cells=[['Record ID','Name','Recorded age','Gender','Barangay','Nature of Work','Origin'],...rows.map(r=>[r.id,r.fullName,r.age,r.gender,r.barangay,r.natureOfWork,r.origin])];
 const date=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Manila'}),filename=`CHILD_LABOR_Records_${date}.${input.format}`;
 const body=input.format==='pdf'?await directoryPdf(cells,'Child Labor Records',date,summary?0:1):input.format==='csv'?Buffer.from(directoryCsv(cells)):directoryXlsx(cells);
 if(body.byteLength>20*1024*1024)throw Error('EXPORT_LIMIT');
 return new Response(new Uint8Array(body),{headers:{...headers,'Content-Type':input.format==='pdf'?'application/pdf':input.format==='csv'?'text/csv; charset=utf-8':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="${filename}"`,'X-Export-Records':String(rows.length)}});
 }catch{return Response.json({error:'Export access or filters could not be verified.'},{status:403,headers});}}

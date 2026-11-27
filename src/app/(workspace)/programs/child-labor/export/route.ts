import {z} from 'zod';
import {requireActiveProfile} from '@/lib/auth/server';
import {exportChildLabor} from '@/features/child-labor/service.server';
import {childLaborQuery} from '@/features/child-labor/model';
import {directoryCsv,directoryXlsx,type ExportCell} from '@/features/exports/encode';
export const dynamic='force-dynamic';
export async function POST(request:Request){const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};try{const origin=request.headers.get('origin');if(origin!==new URL(request.url).origin)return Response.json({error:'Denied'},{status:403,headers});const context=await requireActiveProfile();const input=z.strictObject({format:z.enum(['csv','xlsx']),query:childLaborQuery}).parse(await request.json());const rows=await exportChildLabor(context,input.query),summary=new URL(request.url).searchParams.get('summary')==='1';let cells:ExportCell[][];
 if(summary){cells=[['Measure','Value'],['Filtered entries',rows.length],['Active entries',rows.filter(r=>!r.deletedAt).length],['Archived entries',rows.filter(r=>!!r.deletedAt).length]];for(const field of ['gender','barangay','natureOfWork'] as const){const counts=new Map<string,number>();for(const row of rows){const value=row[field]??'Not recorded';counts.set(value,(counts.get(value)??0)+1);}cells.push([field,'Entries']);for(const [label,count]of [...counts].sort(([a],[b])=>a.localeCompare(b)))cells.push([label,count]);}}
 else cells=[['Record ID','Name','Recorded age','Gender','Barangay','Nature of Work','Origin'],...rows.map(r=>[r.id,r.fullName,r.age,r.gender,r.barangay,r.natureOfWork,r.origin])];
 const filename=`CHILD_LABOR_Records_${new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Manila'})}.${input.format}`;
 return new Response(input.format==='csv'?directoryCsv(cells):new Uint8Array(directoryXlsx(cells)),{headers:{...headers,'Content-Type':input.format==='csv'?'text/csv; charset=utf-8':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="${filename}"`,'X-Export-Records':String(rows.length)}});
 }catch{return Response.json({error:'Export access or filters could not be verified.'},{status:403,headers});}}

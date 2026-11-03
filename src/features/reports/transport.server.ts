import "server-only";
import { AccessError,assertPermission } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";
import { ReportError,generateSyntheticReport } from "./service.server";
import { reportFilename,summaryCsv } from "./csv";
import { MAX_REPORT_BYTES, type ReportPreview } from "./model";

const privateHeaders={"Cache-Control":"private, no-store",Vary:"Cookie, Origin","X-Content-Type-Options":"nosniff"};
const failure=(status:number)=>Response.json({error:status===400?"Report selection is invalid.":status===413?"Report exceeds the demonstration size limit.":status===409?"This report is unavailable for export.":status===503?"Reports are temporarily unavailable.":"Report access is unavailable."},{status,headers:privateHeaders});
/** Same strict Origin/Host convention as Search/Server Actions: NextURL may
 * canonicalize loopback names. No forwarded-host trust, query-string data,
 * supplied filenames/actors, public cache, raw logging or database writes. */
export async function handleReportRequest(request:Request,getContext:()=>Promise<AuthorizationContext>,operation:"preview"|"export",generate:(context:AuthorizationContext,input:unknown,exporting:boolean)=>ReportPreview|Promise<ReportPreview>=generateSyntheticReport){
  try{
    const origin=request.headers.get("origin"),host=request.headers.get("host"),url=new URL(request.url);
    if(request.method!=="POST"||!origin||!host||request.headers.get("sec-fetch-site")==="cross-site")return failure(403);
    try{const parsed=new URL(origin);if(!["http:","https:"].includes(parsed.protocol)||parsed.origin!==origin||parsed.host!==host.toLowerCase()||parsed.protocol!==url.protocol)return failure(403);}catch{return failure(403);}
    const context=await getContext();assertPermission(context,"reports.view");assertPermission(context,"reports.generate");
    if(operation==="export")assertPermission(context,"reports.export");
    if(request.headers.get("content-type")?.split(";",1)[0].trim().toLowerCase()!=="application/json")return failure(400);
    const reader=request.body?.getReader();if(!reader)return failure(400);
    let size=0;const chunks:Uint8Array[]=[];
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return failure(400);}chunks.push(value);}}
    finally{reader.releaseLock();}
    let input:unknown;
    try{const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}input=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{return failure(400);}
    const report=await generate(context,input,operation==="export");
    if(operation==="preview"){
      const output=JSON.stringify(report);if(new TextEncoder().encode(output).byteLength>MAX_REPORT_BYTES)return failure(413);
      return new Response(output,{headers:{...privateHeaders,"Content-Type":"application/json; charset=utf-8"}});
    }
    if(report.state==="unavailable")return failure(409);
    return new Response(summaryCsv(report),{headers:{...privateHeaders,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="${reportFilename(report)}"`}});
  }catch(error){return failure(error instanceof ReportError?error.category==="invalid"?400:error.category==="too_large"?413:503:error instanceof AccessError?error.reason==="unauthenticated"?401:error.reason==="unavailable"?503:403:503);}
}

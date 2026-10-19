import "server-only";
import { AccessError } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";
import { assertDirectoryAccess, reviewUserDraft, UserReviewError } from "./service.server";
const headers={"Cache-Control":"private, no-store",Vary:"Cookie, Origin","X-Content-Type-Options":"nosniff"};
const failure=(status:number)=>Response.json({error:status===400?"User proposal is invalid.":status===409?"The proposal conflicts with this fictional record.":status===503?"User proposal review is temporarily unavailable.":"User administration access is unavailable."},{status,headers});

// Stateless, synthetic-only review. No Auth Admin API, database, invitation,
// password, actor input, audit write or persistence adapter exists on this path.
export async function handleUserReview(request: Request, getContext: () => Promise<AuthorizationContext>) {
  try{
    const origin=request.headers.get("origin"),host=request.headers.get("host"),url=new URL(request.url);
    if(request.method!=="POST"||!origin||!host||request.headers.get("sec-fetch-site")==="cross-site")return failure(403);
    try{const parsed=new URL(origin);if(!["http:","https:"].includes(parsed.protocol)||parsed.origin!==origin||parsed.host!==host.toLowerCase()||parsed.protocol!==url.protocol)return failure(403);}catch{return failure(403);}
    const context=await getContext();assertDirectoryAccess(context);
    if(url.search||request.headers.get("content-type")?.split(";",1)[0].trim().toLowerCase()!=="application/json")return failure(400);
    const reader=request.body?.getReader();if(!reader)return failure(400);
    const chunks:Uint8Array[]=[];let size=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return failure(400);}chunks.push(value);}}finally{reader.releaseLock();}
    let input:unknown;try{const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}input=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{return failure(400);}
    return Response.json(reviewUserDraft(context,input),{headers});
  }catch(error){return failure(error instanceof UserReviewError?error.category==="invalid"?400:409:error instanceof AccessError?error.reason==="unauthenticated"?401:error.reason==="unavailable"?503:403:503);}
}

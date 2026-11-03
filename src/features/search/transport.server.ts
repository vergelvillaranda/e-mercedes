import "server-only";
import type { AuthorizationContext } from "@/lib/auth/types";
import { AccessError, assertPermission } from "@/lib/auth/policy";
import { SearchInputError, searchSyntheticRecords } from "./service.server";

const headers = { "Cache-Control":"private, no-store", Vary:"Cookie, Origin", "X-Content-Type-Options":"nosniff" };
const errorResponse = (status:number) => Response.json({ error:status===400?"Search input is invalid.":status===503?"Search is unavailable. Please try again.":"Search access is unavailable." },{status,headers});
/** Read-only POST keeps search text out of URLs/history. No raw query, provider
 * diagnostics or identity is logged/echoed. Every request re-verifies context. */
export async function handleSearchRequest(request: Request, getContext: () => Promise<AuthorizationContext>, search=searchSyntheticRecords) {
  try {
    const url=new URL(request.url), origin=request.headers.get("origin"),host=request.headers.get("host");
    if (request.method!=="POST" || !origin || !host || request.headers.get("sec-fetch-site")==="cross-site") return errorResponse(403);
    // NextURL canonicalizes loopback hostnames, so request.url is not the raw
    // authority. Compare the exact Origin authority with the incoming Host,
    // as the existing Server Action boundary does. No forwarded-host trust,
    // alternate loopback aliases, missing-Origin bypass or wildcard origins.
    try { const parsed=new URL(origin);if(!["http:","https:"].includes(parsed.protocol)||parsed.origin!==origin||parsed.host!==host.toLowerCase()||parsed.protocol!==url.protocol)return errorResponse(403); }
    catch { return errorResponse(403); }
    const context=await getContext();
    assertPermission(context,"search.use");
    if (request.headers.get("content-type")?.split(";",1)[0].trim().toLowerCase()!=="application/json") return errorResponse(400);
    const reader=request.body?.getReader(); if(!reader)return errorResponse(400);
    let bytes=0; const chunks:Uint8Array[]=[];
    try { while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>2048){await reader.cancel();return errorResponse(400);}chunks.push(value);} }
    finally { reader.releaseLock(); }
    let input:unknown;
    try { const buffer=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.length;}input=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(buffer)); }
    catch { return errorResponse(400); }
    return Response.json(await search(context,input),{headers});
  } catch(error) {
    return errorResponse(error instanceof SearchInputError?400:error instanceof AccessError?error.reason==="unauthenticated"?401:error.reason==="unavailable"?503:403:503);
  }
}

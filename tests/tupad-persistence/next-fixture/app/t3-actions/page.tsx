"use client";
import { useState, useTransition } from "react";
import { createManagedTupadRecord, decideManagedTupadApplication } from "@/features/tupad/management/actions";
export default function Page(){
  const [payload,setPayload]=useState("{}"),[result,setResult]=useState(""),[pending,start]=useTransition();
  return <main><h1>Isolated T3 transport · mocked authentication</h1><label htmlFor="t3-payload">T3 synthetic payload</label><textarea id="t3-payload" value={payload} onChange={event=>setPayload(event.target.value)}/>
    <button disabled={pending} onClick={()=>{setResult("");start(async()=>{try{setResult(JSON.stringify(await createManagedTupadRecord(JSON.parse(payload))));}catch{setResult("TRANSPORT_REJECTED");}});}}>Create through T3 Server Action</button>
    <button disabled={pending} onClick={()=>{setResult("");start(async()=>{try{setResult(JSON.stringify(await decideManagedTupadApplication(JSON.parse(payload))));}catch{setResult("TRANSPORT_REJECTED");}});}}>Decide through TUPAD Server Action</button><pre aria-label="T3 result">{result}</pre></main>;
}

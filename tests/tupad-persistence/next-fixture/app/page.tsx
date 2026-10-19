"use client";
import { useState, useTransition } from "react";
import { createTupadApplication, editTupadApplication } from "@/features/tupad/persistence/actions";

// Test control surface, NOT an application screen/redesign. Synthetic JSON only.
export default function Fixture() {
  const [payload,setPayload]=useState("{}"),[result,setResult]=useState(""),[pending,start]=useTransition();
  return <main>
    <h1>Isolated TUPAD Server Action fixture · mocked authentication</h1>
    <label htmlFor="action-payload">Action payload</label>
    <textarea id="action-payload" value={payload} onChange={event=>setPayload(event.target.value)} />
    <button disabled={pending} onClick={()=>{setResult("");start(async()=>{
      try{setResult(JSON.stringify(await createTupadApplication(JSON.parse(payload))));}catch{setResult("TRANSPORT_REJECTED");}
    });}}>Create through Server Action</button>
    <button disabled={pending} onClick={()=>{setResult("");start(async()=>{
      try{setResult(JSON.stringify(await editTupadApplication(JSON.parse(payload))));}catch{setResult("TRANSPORT_REJECTED");}
    });}}>Edit through Server Action</button>
    <pre aria-label="Action result">{result}</pre>
  </main>;
}

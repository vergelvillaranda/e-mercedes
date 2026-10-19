"use client";
import { useState, useTransition } from "react";
import { createSpesApplication, editSpesApplication } from "@/features/spes/persistence/actions";

// Isolated transport controls, NOT the real SPES workspace or an alternative UI.
export function SpesActionControls() {
  const [payload, setPayload] = useState("{}"), [result, setResult] = useState(""), [pending, start] = useTransition();
  return <>
    <h1>Isolated SPES Server Action fixture · mocked authentication</h1>
    <label htmlFor="spes-action-payload">SPES action payload</label>
    <textarea id="spes-action-payload" value={payload} onChange={event => setPayload(event.target.value)} />
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await createSpesApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Create SPES through Server Action</button>
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await editSpesApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Edit SPES through Server Action</button>
    <pre aria-label="SPES action result">{result}</pre>
  </>;
}

"use client";
import { useState, useTransition } from "react";
import { createCdspApplication, editCdspApplication } from "@/features/cdsp/persistence/actions";

// Isolated transport controls, NOT the real CDSP workspace or an alternative UI.
export function CdspActionControls() {
  const [payload, setPayload] = useState("{}"), [result, setResult] = useState(""), [pending, start] = useTransition();
  return <>
    <h1>Isolated CDSP Server Action fixture · mocked authentication</h1>
    <label htmlFor="cdsp-action-payload">CDSP action payload</label>
    <textarea id="cdsp-action-payload" value={payload} onChange={event => setPayload(event.target.value)} />
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await createCdspApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Create CDSP through Server Action</button>
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await editCdspApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Edit CDSP through Server Action</button>
    <pre aria-label="CDSP action result">{result}</pre>
  </>;
}

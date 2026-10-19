"use client";
import { useState, useTransition } from "react";
import { createGipApplication, editGipApplication } from "@/features/gip/persistence/actions";

// Isolated transport controls, NOT the real GIP workspace or an alternative UI.
export function GipActionControls() {
  const [payload, setPayload] = useState("{}"), [result, setResult] = useState(""), [pending, start] = useTransition();
  return <>
    <h1>Isolated GIP Server Action fixture · mocked authentication</h1>
    <label htmlFor="gip-action-payload">GIP action payload</label>
    <textarea id="gip-action-payload" value={payload} onChange={event => setPayload(event.target.value)} />
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await createGipApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Create GIP through Server Action</button>
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await editGipApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Edit GIP through Server Action</button>
    <pre aria-label="GIP action result">{result}</pre>
  </>;
}

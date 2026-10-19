"use client";
import { useState, useTransition } from "react";
import { createOfwApplication, editOfwApplication } from "@/features/ofw/persistence/actions";

// Isolated transport controls, NOT the real OFW workspace or an alternative UI.
export function OfwActionControls() {
  const [payload, setPayload] = useState("{}"), [result, setResult] = useState(""), [pending, start] = useTransition();
  return <>
    <h1>Isolated OFW Server Action fixture · mocked authentication</h1>
    <label htmlFor="ofw-action-payload">OFW action payload</label>
    <textarea id="ofw-action-payload" value={payload} onChange={event => setPayload(event.target.value)} />
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await createOfwApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Create OFW through Server Action</button>
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await editOfwApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Edit OFW through Server Action</button>
    <pre aria-label="OFW action result">{result}</pre>
  </>;
}

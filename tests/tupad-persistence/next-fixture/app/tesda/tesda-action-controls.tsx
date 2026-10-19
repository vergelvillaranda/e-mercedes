"use client";
import { useState, useTransition } from "react";
import { createTesdaApplication, editTesdaApplication } from "@/features/tesda/persistence/actions";

// Isolated transport controls, NOT the real TESDA workspace or an alternative UI.
export function TesdaActionControls() {
  const [payload, setPayload] = useState("{}"), [result, setResult] = useState(""), [pending, start] = useTransition();
  return <>
    <h1>Isolated TESDA Server Action fixture · mocked authentication</h1>
    <label htmlFor="tesda-action-payload">TESDA action payload</label>
    <textarea id="tesda-action-payload" value={payload} onChange={event => setPayload(event.target.value)} />
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await createTesdaApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Create TESDA through Server Action</button>
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await editTesdaApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Edit TESDA through Server Action</button>
    <pre aria-label="TESDA action result">{result}</pre>
  </>;
}

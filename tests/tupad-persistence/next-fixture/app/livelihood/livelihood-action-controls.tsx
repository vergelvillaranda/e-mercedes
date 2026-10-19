"use client";
import { useState, useTransition } from "react";
import { createLivelihoodApplication, editLivelihoodApplication } from "@/features/livelihood/persistence/actions";

// Isolated transport controls, NOT the real Livelihood workspace or an alternative UI.
export function LivelihoodActionControls() {
  const [payload, setPayload] = useState("{}"), [result, setResult] = useState(""), [pending, start] = useTransition();
  return <>
    <h1>Isolated Livelihood Server Action fixture · mocked authentication</h1>
    <label htmlFor="livelihood-action-payload">Livelihood action payload</label>
    <textarea id="livelihood-action-payload" value={payload} onChange={event => setPayload(event.target.value)} />
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await createLivelihoodApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Create Livelihood through Server Action</button>
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await editLivelihoodApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Edit Livelihood through Server Action</button>
    <pre aria-label="Livelihood action result">{result}</pre>
  </>;
}

"use client";
import { useState, useTransition } from "react";
import { createArtaApplication, editArtaApplication } from "@/features/arta/persistence/actions";

// Isolated transport controls, NOT the real ARTA workspace or an alternative UI.
export function ArtaActionControls() {
  const [payload, setPayload] = useState("{}"), [result, setResult] = useState(""), [pending, start] = useTransition();
  return <>
    <h1>Isolated ARTA Server Action fixture · mocked authentication</h1>
    <label htmlFor="arta-action-payload">ARTA action payload</label>
    <textarea id="arta-action-payload" value={payload} onChange={event => setPayload(event.target.value)} />
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await createArtaApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Create ARTA through Server Action</button>
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await editArtaApplication(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Edit ARTA through Server Action</button>
    <pre aria-label="ARTA action result">{result}</pre>
  </>;
}

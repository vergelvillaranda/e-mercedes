"use client";
import { useState, useTransition } from "react";
import { createJobSeeker, editJobSeeker } from "@/features/job-seekers/persistence/actions";

// Isolated transport controls, NOT the real JobSeeker workspace or an alternative UI.
export function JobSeekerActionControls() {
  const [payload, setPayload] = useState("{}"), [result, setResult] = useState(""), [pending, start] = useTransition();
  return <>
    <h1>Isolated JobSeeker Server Action fixture · mocked authentication</h1>
    <label htmlFor="job-seekers-action-payload">JobSeeker action payload</label>
    <textarea id="job-seekers-action-payload" value={payload} onChange={event => setPayload(event.target.value)} />
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await createJobSeeker(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Create JobSeeker through Server Action</button>
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await editJobSeeker(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Edit JobSeeker through Server Action</button>
    <pre aria-label="JobSeeker action result">{result}</pre>
  </>;
}

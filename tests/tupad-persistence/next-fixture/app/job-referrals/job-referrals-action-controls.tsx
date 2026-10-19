"use client";
import { useState, useTransition } from "react";
import { createJobReferral, editJobReferral } from "@/features/job-referrals/persistence/actions";

// Isolated transport controls, NOT the real JobReferral workspace or an alternative UI.
export function JobReferralActionControls() {
  const [payload, setPayload] = useState("{}"), [result, setResult] = useState(""), [pending, start] = useTransition();
  return <>
    <h1>Isolated JobReferral Server Action fixture · mocked authentication</h1>
    <label htmlFor="job-referrals-action-payload">JobReferral action payload</label>
    <textarea id="job-referrals-action-payload" value={payload} onChange={event => setPayload(event.target.value)} />
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await createJobReferral(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Create JobReferral through Server Action</button>
    <button disabled={pending} onClick={() => { setResult(""); start(async () => {
      try { setResult(JSON.stringify(await editJobReferral(JSON.parse(payload)))); } catch { setResult("TRANSPORT_REJECTED"); }
    }); }}>Edit JobReferral through Server Action</button>
    <pre aria-label="JobReferral action result">{result}</pre>
  </>;
}

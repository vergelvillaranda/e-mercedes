import { headers } from "next/headers";
import { JobSeekerActionControls } from "./job-seekers-action-controls";

export default async function Page() {
  const incoming = await headers();
  const guard = Reflect.get(globalThis, Symbol.for("epeso.job_seekers.fixture.egress")) as { blocked: number } | undefined;
  if (process.env.JOB_SEEKERS_ACTION_FIXTURE !== "isolated-only" || incoming.get("host") !== "127.0.0.1:4325" || !guard) throw new Error("JOB_SEEKERS_ISOLATED_SERVER_REFUSED");
  return <main>
    <p>Server egress guard: enabled</p>
    <output aria-label="Blocked server egress attempts">{guard.blocked}</output>
    <JobSeekerActionControls />
  </main>;
}

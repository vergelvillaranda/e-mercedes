import { headers } from "next/headers";
import { CdspActionControls } from "./cdsp-action-controls";

export default async function Page() {
  const incoming = await headers();
  const guard = Reflect.get(globalThis, Symbol.for("epeso.cdsp.fixture.egress")) as { blocked: number } | undefined;
  if (process.env.CDSP_ACTION_FIXTURE !== "isolated-only" || incoming.get("host") !== "127.0.0.1:4327" || !guard) throw new Error("CDSP_ISOLATED_SERVER_REFUSED");
  return <main>
    <p>Server egress guard: enabled</p>
    <output aria-label="Blocked server egress attempts">{guard.blocked}</output>
    <CdspActionControls />
  </main>;
}

import { headers } from "next/headers";
import { OfwActionControls } from "./ofw-action-controls";

export default async function Page() {
  const incoming = await headers();
  const guard = Reflect.get(globalThis, Symbol.for("epeso.ofw.fixture.egress")) as { blocked: number } | undefined;
  if (process.env.OFW_ACTION_FIXTURE !== "isolated-only" || incoming.get("host") !== "127.0.0.1:4323" || !guard) throw new Error("OFW_ISOLATED_SERVER_REFUSED");
  return <main>
    <p>Server egress guard: enabled</p>
    <output aria-label="Blocked server egress attempts">{guard.blocked}</output>
    <OfwActionControls />
  </main>;
}

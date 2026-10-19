import { headers } from "next/headers";
import { GipActionControls } from "./gip-action-controls";

export default async function Page() {
  const incoming = await headers();
  const guard = Reflect.get(globalThis, Symbol.for("epeso.gip.fixture.egress")) as { blocked: number } | undefined;
  if (process.env.GIP_ACTION_FIXTURE !== "isolated-only" || incoming.get("host") !== "127.0.0.1:4328" || !guard) throw new Error("GIP_ISOLATED_SERVER_REFUSED");
  return <main>
    <p>Server egress guard: enabled</p>
    <output aria-label="Blocked server egress attempts">{guard.blocked}</output>
    <GipActionControls />
  </main>;
}

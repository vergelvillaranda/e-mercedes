import { headers } from "next/headers";
import { SpesActionControls } from "./spes-action-controls";

export default async function Page() {
  const incoming = await headers();
  const guard = Reflect.get(globalThis, Symbol.for("epeso.spes.fixture.egress")) as { blocked: number } | undefined;
  if (process.env.SPES_ACTION_FIXTURE !== "isolated-only" || incoming.get("host") !== "127.0.0.1:4321" || !guard) throw new Error("SPES_ISOLATED_SERVER_REFUSED");
  return <main>
    <p>Server egress guard: enabled</p>
    <output aria-label="Blocked server egress attempts">{guard.blocked}</output>
    <SpesActionControls />
  </main>;
}

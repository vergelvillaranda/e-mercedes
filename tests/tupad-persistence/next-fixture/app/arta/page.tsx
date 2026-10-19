import { headers } from "next/headers";
import { ArtaActionControls } from "./arta-action-controls";

export default async function Page() {
  const incoming = await headers();
  const guard = Reflect.get(globalThis, Symbol.for("epeso.arta.fixture.egress")) as { blocked: number } | undefined;
  if (process.env.ARTA_ACTION_FIXTURE !== "isolated-only" || incoming.get("host") !== "127.0.0.1:4329" || !guard) throw new Error("ARTA_ISOLATED_SERVER_REFUSED");
  return <main>
    <p>Server egress guard: enabled</p>
    <output aria-label="Blocked server egress attempts">{guard.blocked}</output>
    <ArtaActionControls />
  </main>;
}

import { headers } from "next/headers";
import { TesdaActionControls } from "./tesda-action-controls";

export default async function Page() {
  const incoming = await headers();
  const guard = Reflect.get(globalThis, Symbol.for("epeso.tesda.fixture.egress")) as { blocked: number } | undefined;
  if (process.env.TESDA_ACTION_FIXTURE !== "isolated-only" || incoming.get("host") !== "127.0.0.1:4324" || !guard) throw new Error("TESDA_ISOLATED_SERVER_REFUSED");
  return <main>
    <p>Server egress guard: enabled</p>
    <output aria-label="Blocked server egress attempts">{guard.blocked}</output>
    <TesdaActionControls />
  </main>;
}

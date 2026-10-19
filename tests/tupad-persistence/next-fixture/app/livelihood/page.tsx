import { headers } from "next/headers";
import { LivelihoodActionControls } from "./livelihood-action-controls";

export default async function Page() {
  const incoming = await headers();
  const guard = Reflect.get(globalThis, Symbol.for("epeso.livelihood.fixture.egress")) as { blocked: number } | undefined;
  if (process.env.LIVELIHOOD_ACTION_FIXTURE !== "isolated-only" || incoming.get("host") !== "127.0.0.1:4322" || !guard) throw new Error("LIVELIHOOD_ISOLATED_SERVER_REFUSED");
  return <main>
    <p>Server egress guard: enabled</p>
    <output aria-label="Blocked server egress attempts">{guard.blocked}</output>
    <LivelihoodActionControls />
  </main>;
}

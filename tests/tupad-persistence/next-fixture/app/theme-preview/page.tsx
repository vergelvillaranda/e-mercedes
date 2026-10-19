import { SidebarNavigation } from "@/components/layout/sidebar-navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export const dynamic = "force-dynamic";

/** Isolated presentation sample only. No production route, identity or data. */
export default function Page() {
  if (process.env.TUPAD_ACTION_FIXTURE !== "isolated-only" || !Reflect.get(globalThis, Symbol.for("epeso.arta.fixture.egress"))) throw new Error("ISOLATED_THEME_OPT_IN_REQUIRED");
  return <main className="page-container space-y-5"><h1 className="type-page-title">Isolated theme and focus sample</h1>
    <div className="grid items-start gap-4 md:grid-cols-2">
      <section aria-label="Navigation theme sample" className="rounded-xl bg-sidebar text-sidebar-foreground"><SidebarNavigation pathname="/dashboard" allowedHrefs={["/dashboard", "/programs/spes"]} /></section>
      <section aria-label="Control theme sample" className="grid gap-4 rounded-xl border bg-card p-5">
        <div className="flex flex-wrap gap-3"><Button>Primary action sample</Button><Button variant="secondary">Secondary action sample</Button><Button disabled>Disabled action sample</Button></div>
        <label htmlFor="theme-focus">Focus sample</label><Input id="theme-focus" placeholder="Synthetic text only" />
        <p className="rounded-lg bg-success p-3 text-success-foreground">Synthetic success feedback</p>
        <p className="rounded-lg bg-danger p-3 text-danger-foreground">Synthetic error feedback</p>
      </section>
    </div>
  </main>;
}

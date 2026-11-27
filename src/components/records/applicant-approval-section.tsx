import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";

export function ApplicantApprovalSection({ description, children }: { description: string; children: ReactNode }) {
  return <section aria-label="Applicant Approval" className="glass-surface mt-6 grid gap-4 rounded-2xl border border-emerald-700/20 bg-emerald-50/50 p-4 sm:p-5">
    <h3 className="flex items-center gap-2 text-base font-semibold"><ShieldCheck aria-hidden="true" className="size-5 shrink-0 text-emerald-700"/>Applicant Approval</h3>
    <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
    {children}
  </section>;
}

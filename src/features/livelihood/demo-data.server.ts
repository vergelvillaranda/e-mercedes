import "server-only";
import { LIVELIHOOD_STATUSES, type LivelihoodDemoRecord } from "./demo-records";

/** Fictional data only; supplied after the Livelihood server route guard. */
export const LIVELIHOOD_DEMO_RECORDS: readonly LivelihoodDemoRecord[] = Object.freeze(Array.from({ length: 24 }, (_, index) => Object.freeze({
  id: `demo-livelihood-${index + 1}`,
  demonstration: true as const,
  applicantName: `Demonstration Applicant ${String(index + 1).padStart(2, "0")}`,
  projectType: index === 0 ? null : `Fictional Project Type ${["A", "B", "C"][index % 3]}`,
  dateFiled: index === 0 ? null : index < 12 ? "2026-01-15" : "2026-02-15",
  assistanceAmount: index === 0 ? null : ["9.99", "10.00", "100.00", "0.00"][index % 4],
  status: LIVELIHOOD_STATUSES[index % LIVELIHOOD_STATUSES.length],
})));

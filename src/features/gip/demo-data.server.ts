import "server-only";
import { GIP_STATUSES, type GipDemoRecord } from "./demo-records";

/** Fictional data only; supplied after the GIP server route guard. */
export const GIP_DEMO_RECORDS: readonly GipDemoRecord[] = Object.freeze(Array.from({ length: 24 }, (_, index) => Object.freeze({
  id: `demo-gip-${index + 1}`,
  demonstration: true as const,
  internName: `Demonstration Intern ${String(index + 1).padStart(2, "0")}`,
  assignedOffice: index === 0 ? null : `Fictional Assigned Office ${["A", "B", "C"][index % 3]}`,
  startDate: index === 0 ? null : index < 12 ? "2026-01-15" : "2026-02-15",
  monthlyAllowance: index === 0 ? null : ["9.99", "10.00", "100.00", "0.00"][index % 4],
  status: GIP_STATUSES[index % GIP_STATUSES.length],
})));

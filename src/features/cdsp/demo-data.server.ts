import "server-only";
import { CDSP_STATUSES, type CdspDemoRecord } from "./demo-records";

/** Fictional data only; supplied after the CDSP server route guard. */
export const CDSP_DEMO_RECORDS: readonly CdspDemoRecord[] = Object.freeze(Array.from({ length: 24 }, (_, index) => Object.freeze({
  id: `demo-cdsp-${index + 1}`,
  demonstration: true as const,
  beneficiaryGroup: `Demonstration Beneficiary ${String(index + 1).padStart(2, "0")}`,
  activity: index === 0 ? null : `Fictional Activity ${["A", "B", "C"][index % 3]}`,
  activityDate: index === 0 ? null : index < 12 ? "2026-01-15" : "2026-02-15",
  budget: index === 0 ? null : ["9.99", "10.00", "100.00", "0.00"][index % 4],
  status: CDSP_STATUSES[index % CDSP_STATUSES.length],
})));

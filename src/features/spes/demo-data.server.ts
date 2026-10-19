import "server-only";
import { SPES_STATUSES, type SpesDemoRecord } from "./demo-records";

/** Fictional data only; supplied after the SPES server route guard. */
export const SPES_DEMO_RECORDS: readonly SpesDemoRecord[] = Object.freeze(Array.from({ length: 24 }, (_, index) => Object.freeze({
  id: `demo-spes-${index + 1}`,
  demonstration: true as const,
  studentName: `Demonstration Student ${String(index + 1).padStart(2, "0")}`,
  school: index === 0 ? null : `Fictional School ${["A", "B", "C"][index % 3]}`,
  assignedEmployer: index === 0 ? null : `Fictional Employer ${index < 12 ? "A" : "B"}`,
  allowance: index === 0 ? null : ["9.99", "10.00", "100.00", "0.00"][index % 4],
  applicationStatus: SPES_STATUSES[index % SPES_STATUSES.length],
})));

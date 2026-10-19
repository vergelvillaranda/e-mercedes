import "server-only";
import { ARTA_STATUSES, type ArtaDemoRecord } from "./demo-records";

/** Explicit fictional statuses, independent from target/actual comparisons. */
export const ARTA_DEMO_RECORDS: readonly ArtaDemoRecord[] = Object.freeze(Array.from({ length: 24 }, (_, index) => Object.freeze({
  id: `demo-arta-${index + 1}`,
  demonstration: true as const,
  serviceTransaction: `Demonstration Transaction ${String(index + 1).padStart(2, "0")}`,
  targetProcessingDays: index === 0 ? null : ["3", "10", "2"][index % 3],
  actualDays: index === 0 ? null : ["2", "10", "100", "0"][index % 4],
  reportingMonth: index === 0 ? null : index < 12 ? "2026-01" : "2026-02",
  status: ARTA_STATUSES[index % ARTA_STATUSES.length],
})));

import "server-only";
import { TESDA_STATUSES, type TesdaDemoRecord } from "./demo-records";

/** Fictional data only; supplied after the TESDA server route guard. */
export const TESDA_DEMO_RECORDS: readonly TesdaDemoRecord[] = Object.freeze(Array.from({ length: 24 }, (_, index) => Object.freeze({
  id: `demo-tesda-${index + 1}`,
  demonstration: true as const,
  traineeName: `Demonstration Trainee ${String(index + 1).padStart(2, "0")}`,
  course: index === 0 ? null : `Fictional Course ${["A", "B", "C"][index % 3]}`,
  trainingProvider: index === 0 ? null : `Fictional Provider ${index < 12 ? "A" : "B"}`,
  schedule: index === 0 ? null : `DEMO-SCHEDULE-${String(index + 1).padStart(4, "0")}`,
  status: TESDA_STATUSES[index % TESDA_STATUSES.length],
})));

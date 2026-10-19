import "server-only";
import { JOB_SEEKERS_STATUSES, type JobSeekerDemoRecord } from "./demo-records";

/** Fictional data only; supplied after the JobSeeker server route guard. */
export const JOB_SEEKERS_DEMO_RECORDS: readonly JobSeekerDemoRecord[] = Object.freeze(Array.from({ length: 24 }, (_, index) => Object.freeze({
  // Stable fictional record UUIDs, unrelated to Supabase Auth/person identity.
  id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  demonstration: true as const,
  fullName: `Demonstration Job Seeker ${String(index + 1).padStart(2, "0")}`,
  skillField: index === 0 ? null : `Fictional Skill/Field ${["A", "B", "C"][index % 3]}`,
  dateRegistered: index === 0 ? null : index < 12 ? "2026-01-15" : "2026-02-15",
  contact: index === 0 ? null : `DEMO-JS-CONTACT-${String(index + 1).padStart(4, "0")}`,
  status: JOB_SEEKERS_STATUSES[index % JOB_SEEKERS_STATUSES.length],
})));

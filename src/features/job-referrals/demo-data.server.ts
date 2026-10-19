import "server-only";
import { JOB_REFERRALS_STATUSES, type JobReferralDemoRecord } from "./demo-records";

/** Fictional data only; supplied after the JobReferral server route guard. */
export const JOB_REFERRALS_DEMO_RECORDS: readonly JobReferralDemoRecord[] = Object.freeze(Array.from({ length: 24 }, (_, index) => Object.freeze({
  // Stable fictional record UUIDs, unrelated to Supabase Auth/person identity.
  id: `00000001-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  demonstration: true as const,
  applicantName: `Demonstration Job Referral ${String(index + 1).padStart(2, "0")}`,
  employer: index === 0 ? null : `Fictional Employer ${["A", "B", "C"][index % 3]}`,
  dateIssued: index === 0 ? null : index < 12 ? "2026-01-15" : "2026-02-15",
  position: index === 0 ? null : `DEMO-JR-POSITION-${String(index + 1).padStart(4, "0")}`,
  status: JOB_REFERRALS_STATUSES[index % JOB_REFERRALS_STATUSES.length],
})));

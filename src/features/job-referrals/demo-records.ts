import { z } from "zod";

export const JOB_REFERRALS_STATUSES = ["Issued", "Interviewed", "Hired", "Not Hired"] as const;
export type JobReferralDemoRecord = Readonly<{
  id: string;
  demonstration: true;
  applicantName: string;
  employer: string | null;
  dateIssued: string | null;
  position: string | null;
  status: typeof JOB_REFERRALS_STATUSES[number];
}>;

export function jobReferralSearchValues(record: JobReferralDemoRecord): readonly string[] {
  return [record.applicantName, record.employer ?? "", record.dateIssued ?? "", record.position ?? "", record.status];
}

export function findJobReferralDemoRecord(records: readonly JobReferralDemoRecord[], id: unknown) {
  if (typeof id !== "string" || !z.uuid().safeParse(id).success) return null;
  return records.find(record => record.id.toLowerCase() === id.toLowerCase() && record.demonstration === true) ?? null;
}

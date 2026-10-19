import { z } from "zod";

export const JOB_SEEKERS_STATUSES = ["Registered", "Referred", "Placed", "Inactive"] as const;
export type JobSeekerDemoRecord = Readonly<{
  id: string;
  demonstration: true;
  fullName: string;
  skillField: string | null;
  dateRegistered: string | null;
  contact: string | null;
  status: typeof JOB_SEEKERS_STATUSES[number];
}>;

export function jobSeekerSearchValues(record: JobSeekerDemoRecord): readonly string[] {
  return [record.fullName, record.skillField ?? "", record.dateRegistered ?? "", record.contact ?? "", record.status];
}

export function findJobSeekerDemoRecord(records: readonly JobSeekerDemoRecord[], id: unknown) {
  if (typeof id !== "string" || !z.uuid().safeParse(id).success) return null;
  return records.find(record => record.id.toLowerCase() === id.toLowerCase() && record.demonstration === true) ?? null;
}


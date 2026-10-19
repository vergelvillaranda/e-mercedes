export const SPES_STATUSES = ["Applied", "Endorsed", "Deployed", "Completed"] as const;
export type SpesDemoRecord = Readonly<{
  id: string;
  demonstration: true;
  studentName: string;
  school: string | null;
  assignedEmployer: string | null;
  allowance: string | null;
  applicationStatus: typeof SPES_STATUSES[number];
}>;

export function spesSearchValues(record: SpesDemoRecord): readonly string[] {
  return [record.studentName, record.school ?? "", record.assignedEmployer ?? "", record.allowance ?? "", record.applicationStatus];
}

export function findSpesDemoRecord(records: readonly SpesDemoRecord[], id: unknown) {
  if (typeof id !== "string" || !/^demo-spes-[1-9]\d{0,8}$/.test(id)) return null;
  return records.find(record => record.id === id && record.demonstration === true) ?? null;
}

/** Fixed-width decimal sort key; never use binary floating point for amounts.
 * Presentation and search continue to use the original text, not this key.
 */
export function spesAllowanceSortValue(record: SpesDemoRecord) {
  if (record.allowance === null) return "";
  const [whole, fraction = ""] = record.allowance.split(".");
  return whole.padStart(12, "0") + fraction.padEnd(2, "0");
}

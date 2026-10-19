export const GIP_STATUSES = ["Onboarding", "Active", "Completed"] as const;
export type GipDemoRecord = Readonly<{
  id: string;
  demonstration: true;
  internName: string;
  assignedOffice: string | null;
  startDate: string | null;
  monthlyAllowance: string | null;
  status: typeof GIP_STATUSES[number];
}>;

export function gipSearchValues(record: GipDemoRecord): readonly string[] {
  return [record.internName, record.assignedOffice ?? "", record.startDate ?? "", record.monthlyAllowance ?? "", record.status];
}

export function findGipDemoRecord(records: readonly GipDemoRecord[], id: unknown) {
  if (typeof id !== "string" || !/^demo-gip-[1-9]\d{0,8}$/.test(id)) return null;
  return records.find(record => record.id === id && record.demonstration === true) ?? null;
}

/** Fixed-width decimal sort key; never use binary floating point for amounts.
 * Presentation and search continue to use the original text, not this key.
 */
export function gipAmountSortValue(record: GipDemoRecord) {
  if (record.monthlyAllowance === null) return "";
  const [whole, fraction = ""] = record.monthlyAllowance.split(".");
  return whole.padStart(12, "0") + fraction.padEnd(2, "0");
}

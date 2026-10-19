export const CDSP_STATUSES = ["Proposed", "Approved", "Ongoing", "Completed"] as const;
export type CdspDemoRecord = Readonly<{
  id: string;
  demonstration: true;
  beneficiaryGroup: string;
  activity: string | null;
  activityDate: string | null;
  budget: string | null;
  status: typeof CDSP_STATUSES[number];
}>;

export function cdspSearchValues(record: CdspDemoRecord): readonly string[] {
  return [record.beneficiaryGroup, record.activity ?? "", record.activityDate ?? "", record.budget ?? "", record.status];
}

export function findCdspDemoRecord(records: readonly CdspDemoRecord[], id: unknown) {
  if (typeof id !== "string" || !/^demo-cdsp-[1-9]\d{0,8}$/.test(id)) return null;
  return records.find(record => record.id === id && record.demonstration === true) ?? null;
}

/** Fixed-width decimal sort key; never use binary floating point for amounts.
 * Presentation and search continue to use the original text, not this key.
 */
export function cdspAmountSortValue(record: CdspDemoRecord) {
  if (record.budget === null) return "";
  const [whole, fraction = ""] = record.budget.split(".");
  return whole.padStart(12, "0") + fraction.padEnd(2, "0");
}

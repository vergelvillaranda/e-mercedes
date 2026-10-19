export const LIVELIHOOD_STATUSES = ["Pending", "Needs Review", "Approved", "Released"] as const;
export type LivelihoodDemoRecord = Readonly<{
  id: string;
  demonstration: true;
  applicantName: string;
  projectType: string | null;
  dateFiled: string | null;
  assistanceAmount: string | null;
  status: typeof LIVELIHOOD_STATUSES[number];
}>;

export function livelihoodSearchValues(record: LivelihoodDemoRecord): readonly string[] {
  return [record.applicantName, record.projectType ?? "", record.dateFiled ?? "", record.assistanceAmount ?? "", record.status];
}

export function findLivelihoodDemoRecord(records: readonly LivelihoodDemoRecord[], id: unknown) {
  if (typeof id !== "string" || !/^demo-livelihood-[1-9]\d{0,8}$/.test(id)) return null;
  return records.find(record => record.id === id && record.demonstration === true) ?? null;
}

/** Fixed-width decimal sort key; never use binary floating point for amounts.
 * Presentation and search continue to use the original text, not this key.
 */
export function livelihoodAmountSortValue(record: LivelihoodDemoRecord) {
  if (record.assistanceAmount === null) return "";
  const [whole, fraction = ""] = record.assistanceAmount.split(".");
  return whole.padStart(12, "0") + fraction.padEnd(2, "0");
}

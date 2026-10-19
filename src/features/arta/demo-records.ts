export const ARTA_STATUSES = ["Compliant", "Delayed", "Under Review"] as const;
export type ArtaDemoRecord = Readonly<{
  id: string;
  demonstration: true;
  serviceTransaction: string;
  targetProcessingDays: string | null;
  actualDays: string | null;
  reportingMonth: string | null;
  status: typeof ARTA_STATUSES[number];
}>;
export function artaSearchValues(record: ArtaDemoRecord): readonly string[] {
  return [record.serviceTransaction, record.targetProcessingDays ?? "", record.actualDays ?? "", record.reportingMonth ?? "", record.status];
}
export function findArtaDemoRecord(records: readonly ArtaDemoRecord[], id: unknown) {
  if (typeof id !== "string" || !/^demo-arta-[1-9]\d{0,8}$/.test(id)) return null;
  return records.find(record => record.id === id && record.demonstration === true) ?? null;
}
/** Canonical integer text, fixed width for numerical sorting. Missing is not zero. */
export function artaDaysSortValue(value: string | null) {
  return value === null ? "" : value.padStart(10, "0");
}

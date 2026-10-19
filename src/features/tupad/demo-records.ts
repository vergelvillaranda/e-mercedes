/** Shared view model only. Expanded fixture values live in demo-data.server.ts,
 * never in a public browser module. Not an approved persistence/write schema.
 */
export const TUPAD_STATUSES = ["Pending", "Approved", "Released", "Completed"] as const;
export type TupadDemoRecord = {
  id: string; tupadId: string; fullName: string; barangay: string;
  firstName: string | null; middleName: string | null; lastName: string | null; extensionName: string | null;
  municipality: string; batchPeriod: string; status: typeof TUPAD_STATUSES[number];
  sex: string | null; birthdate: string | null; contact: string | null;
  street: string | null; province: string | null;
  daysWorked: number | null; dailyWage: string | null; totalAmount: string | null;
  sourceFile: string | null; sourceSheet: string | null;
  demonstration: true;
};

/** Resolve only within the caller's authorized collection. Never interpret IDs
 * as paths, SQL, URLs, array indices or object property names; no raw ID echo.
 */
export function findTupadDemoRecord(records: readonly TupadDemoRecord[], id: unknown) {
  if (typeof id !== "string" || !/^demo-tupad-[1-9]\d{0,8}$/.test(id)) return null;
  return records.find((record) => record.id === id) ?? null;
}

export function tupadSearchValues(record: TupadDemoRecord) {
  return [record.tupadId, record.fullName, record.barangay, record.municipality, record.batchPeriod, record.status];
}

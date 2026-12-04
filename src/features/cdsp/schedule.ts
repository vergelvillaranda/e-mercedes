export type CdspScheduleRecord = Readonly<{
  id: string;
  recordNumber: number;
  activityDate: string;
  school: string;
  participants: string | null;
  version: number;
}>;

export function cdspScheduleSearchValues(record: CdspScheduleRecord): readonly string[] {
  return [String(record.recordNumber), record.activityDate, record.school, record.participants ?? ""];
}

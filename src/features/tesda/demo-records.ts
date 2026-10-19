export const TESDA_STATUSES = ["Enrolled", "Ongoing", "Completed", "Certified"] as const;
export type TesdaDemoRecord = Readonly<{
  id: string;
  demonstration: true;
  traineeName: string;
  course: string | null;
  trainingProvider: string | null;
  schedule: string | null;
  status: typeof TESDA_STATUSES[number];
}>;

export function tesdaSearchValues(record: TesdaDemoRecord): readonly string[] {
  return [record.traineeName, record.course ?? "", record.trainingProvider ?? "", record.schedule ?? "", record.status];
}

export function findTesdaDemoRecord(records: readonly TesdaDemoRecord[], id: unknown) {
  if (typeof id !== "string" || !/^demo-tesda-[1-9]\d{0,8}$/.test(id)) return null;
  return records.find(record => record.id === id && record.demonstration === true) ?? null;
}

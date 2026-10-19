export const OFW_STATUSES = ["Pre-departure", "Documentation", "Deployed", "Returned"] as const;
export type OfwDemoRecord = Readonly<{
  id: string;
  demonstration: true;
  applicantName: string;
  destinationCountry: string | null;
  recruitmentAgency: string | null;
  contact: string | null;
  status: typeof OFW_STATUSES[number];
}>;

export function ofwSearchValues(record: OfwDemoRecord): readonly string[] {
  return [record.applicantName, record.destinationCountry ?? "", record.recruitmentAgency ?? "", record.contact ?? "", record.status];
}

export function findOfwDemoRecord(records: readonly OfwDemoRecord[], id: unknown) {
  if (typeof id !== "string" || !/^demo-ofw-[1-9]\d{0,8}$/.test(id)) return null;
  return records.find(record => record.id === id && record.demonstration === true) ?? null;
}

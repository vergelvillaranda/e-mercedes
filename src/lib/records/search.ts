/** Search only the fields deliberately disclosed by each module, never raw DTOs. */
export function normalizeRecordSearch(value: string) {
  return value.normalize("NFKC").trim().toLocaleLowerCase("en");
}

export function filterRecords<T>(
  records: readonly T[],
  query: string,
  searchValues: (record: T) => readonly string[],
  predicate: (record: T) => boolean = () => true,
) {
  const normalized = normalizeRecordSearch(query);
  return records.filter((record) => predicate(record) && (!normalized ||
    searchValues(record).some((value) => normalizeRecordSearch(value).includes(normalized))));
}

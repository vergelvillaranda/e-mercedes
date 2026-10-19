/** Calendar presentation only. This is NOT a government working-day policy. */
export function isReportingMonth(month: string) { return /^(?!0000)[0-9]{4}-(?:0[1-9]|1[0-2])$/.test(month); }
export function currentReportingMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit" }).formatToParts(now);
  return `${parts.find(p => p.type === "year")!.value.padStart(4, "0")}-${parts.find(p => p.type === "month")!.value}`;
}
export function monthLabel(month: string) {
  if (!isReportingMonth(month)) throw new Error("INVALID_REPORTING_MONTH");
  return calendarDate(`${month}-01`).toLocaleDateString("en-US", { year: "numeric", month: "long" });
}
export function calendarDate(value: string) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || !isReportingMonth(value.slice(0, 7))) throw new Error("INVALID_CALENDAR_DATE");
  const [year, month, day] = value.split("-").map(Number), date = new Date(0);
  date.setHours(12, 0, 0, 0); date.setFullYear(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) throw new Error("INVALID_CALENDAR_DATE");
  return date;
}
export function calendarDateKey(date: Date) {
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

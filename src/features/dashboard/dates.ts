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

/** Monday–Friday convention only. No holidays or office closures are assumed.
 * Elapsed weekdays include today, based on the Asia/Manila calendar date. */
export function reportingPeriod(now=new Date()){
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const part=(key:string)=>today.find(p=>p.type===key)!.value;
  const year=Number(part("year")),month=Number(part("month")),day=Number(part("day"));
  const days=new Date(Date.UTC(year,month,0)).getUTCDate();let total=0,elapsed=0;
  for(let d=1;d<=days;d++){const weekday=new Date(Date.UTC(year,month-1,d)).getUTCDay();if(weekday!==0&&weekday!==6){total++;if(d<=day)elapsed++;}}
  return {month:`${year}-${part("month")}`,today:`${year}-${part("month")}-${part("day")}`,total,elapsed,remaining:total-elapsed,progress:Math.round(elapsed/total*100)};
}
export function shiftMonth(period:string,offset:number){
  if(!isReportingMonth(period))throw Error("INVALID_REPORTING_MONTH");
  const [y,m]=period.split("-").map(Number),date=new Date(Date.UTC(y,m-1+offset,1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,"0")}`;
}

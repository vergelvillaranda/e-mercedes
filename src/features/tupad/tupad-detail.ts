import type { RecordDetailSection } from "@/components/records/record-detail-dialog";
import type { TupadDemoRecord } from "./demo-records";

/** PDF sections 5.3, 7.2 and 7.3: display stored values verbatim. No payroll,
 * release classification, age calculation or filesystem link is created.
 * Decimal strings retain their supplied precision; no floating-point conversion.
 */
export function tupadDetailSections(record: TupadDemoRecord): readonly RecordDetailSection[] {
  return [
    { title: "Beneficiary information", fields: [
      { label: "TUPAD ID No.", value: record.tupadId },
      { label: "Full name", value: record.fullName },
      { label: "Sex", value: record.sex },
      { label: "Birthdate (YYYY-MM-DD)", value: record.birthdate },
      { label: "Contact number", value: record.contact },
    ] },
    { title: "Address information", fields: [
      { label: "Street", value: record.street },
      { label: "Barangay", value: record.barangay },
      { label: "Municipality", value: record.municipality },
      { label: "Province", value: record.province },
    ] },
    { title: "Program information", fields: [
      { label: "Batch / Period", value: record.batchPeriod },
      { label: "Status", value: record.status },
      { label: "Days worked", value: record.daysWorked },
      { label: "Daily wage (PHP)", value: record.dailyWage },
      { label: "Total amount (PHP)", value: record.totalAmount },
    ] },
    { title: "Historical source information", fields: [
      { label: "Source file", value: record.sourceFile },
      { label: "Source sheet", value: record.sourceSheet },
    ] },
  ];
}

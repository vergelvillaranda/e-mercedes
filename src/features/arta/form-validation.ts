import { z } from "zod";
import type { RecordFormField, RecordFormValues } from "@/components/records/record-form-dialog";
import { ARTA_STATUSES, type ArtaDemoRecord } from "./demo-records";

type ArtaField = RecordFormField & {
  name: "serviceTransaction" | "targetProcessingDays" | "actualDays" | "reportingMonth" | "status";
  required: boolean; maxLength: number;
  rule: "text" | "month" | "days" | "status";
  source: "PDF §5.3";
  businessApproval: "pending owner approval";
};
/** Configurable engineering proposal, NOT an approved ARTA deadline,
 * requiredness, working-day, compliance or status-transition policy.
 * Month uses YYYY-MM to distinguish years, without a timezone or invented day.
 */
const fields: readonly Omit<ArtaField, "source" | "businessApproval">[] = [
  { name: "serviceTransaction", label: "Service / Transaction", section: "Service information", required: true, maxLength: 240, rule: "text" },
  { name: "targetProcessingDays", label: "Target Processing Days", section: "Processing information", required: false, maxLength: 10, rule: "days", inputMode: "numeric" },
  { name: "actualDays", label: "Actual Days", section: "Processing information", required: false, maxLength: 10, rule: "days", inputMode: "numeric" },
  { name: "reportingMonth", label: "Month", section: "Processing information", required: false, maxLength: 7, rule: "month", description: "Reporting month as YYYY-MM (for example, 2026-01). Provisional representation; no calendar policy is inferred." },
  { name: "status", label: "Status", section: "Processing information", required: true, maxLength: 20, rule: "status", type: "select", options: ARTA_STATUSES.map(value => ({ value, label: value })) },
];
export const ARTA_VALIDATION_MATRIX: readonly ArtaField[] = fields.map(item => ({ ...item, source: "PDF §5.3", businessApproval: "pending owner approval",
  description: item.description ?? (item.required ? "Provisionally required for this demo, not an approved office policy." : undefined),
}));
export function createArtaFormSchema(requiredOverrides: Partial<Record<ArtaField["name"], boolean>> = {}) {
  return z.object(Object.fromEntries(ARTA_VALIDATION_MATRIX.map(field => {
    let rule = z.string().trim().max(field.maxLength, `Use ${field.maxLength} characters or fewer.`)
      .refine(value => !/[\u0000-\u001f\u007f]/.test(value), "Remove control characters.");
    if (requiredOverrides[field.name] ?? field.required) rule = rule.min(1, `${field.label} is required for this demo.`);
    if (field.rule === "status") rule = rule.refine(value => ARTA_STATUSES.includes(value as ArtaDemoRecord["status"]), "Select one of the three defined ARTA statuses.");
    if (field.rule === "month") rule = rule.refine(value => !value || /^(?!0000)[0-9]{4}-(?:0[1-9]|1[0-2])$/.test(value), "Use a valid reporting month (YYYY-MM, years 0001–9999).");
    if (field.rule === "days") rule = rule.refine(value => !value || (/^(?:0|[1-9][0-9]{0,9})$/.test(value) && Number(value) <= 2147483647), "Use a non-negative whole number up to 2147483647 (technical PostgreSQL limit), without commas or leading zeroes.");
    return [field.name, rule];
  }))).strict();
}
export const ARTA_FORM_SCHEMA = createArtaFormSchema();
export function artaFormDefaults(record?: ArtaDemoRecord): RecordFormValues {
  return Object.fromEntries(ARTA_VALIDATION_MATRIX.map(field => [field.name,
    record ? record[field.name] ?? "" : field.name === "status" ? "Under Review" : "",
  ]));
}
export function artaRecordFromForm(id: string, values: RecordFormValues): ArtaDemoRecord {
  return { id, demonstration: true, serviceTransaction: values.serviceTransaction,
    targetProcessingDays: values.targetProcessingDays || null, actualDays: values.actualDays || null,
    reportingMonth: values.reportingMonth || null, status: values.status as ArtaDemoRecord["status"] };
}

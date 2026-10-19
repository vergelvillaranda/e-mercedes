import { z } from "zod";
import type { RecordFormField } from "@/components/records/record-form-dialog";
import { TUPAD_STATUSES, type TupadDemoRecord } from "./demo-records";

type MatrixField = RecordFormField & {
  name: string; section: string; required: boolean; maxLength: number;
  rule: "text" | "date" | "days" | "amount" | "status";
  source: "PDF §5.3 / §7.2"; businessRequiredness: "owner approval pending";
};
const beneficiary = "Beneficiary information", address = "Address", program = "Program information", provenance = "Historical provenance";
const field = (name: string, label: string, section: string, required = false,
  rule: MatrixField["rule"] = "text", maxLength = 120): MatrixField => ({
  name, label, section, required, rule, maxLength,
  source: "PDF §5.3 / §7.2", businessRequiredness: "owner approval pending",
  description: required ? "Required for this demonstration UI only; office requiredness is unconfirmed." : undefined,
  ...(rule === "date" ? { type: "date" as const } : {}),
  ...(rule === "days" ? { inputMode: "numeric" as const } : {}),
  ...(rule === "amount" ? { inputMode: "decimal" as const } : {}),
  ...(rule === "status" ? { type: "select" as const, options: TUPAD_STATUSES.map(value => ({ value, label: value })) } : {}),
});

/** Configurable DEMO UI matrix, not an approved database/business contract.
 * Length/precision/integer constraints below are provisional technical limits.
 * Required fields, name/sex/contact conventions, age/future-date rules, fractional
 * days, amount ranges/precision, uniqueness and status transitions need owner approval.
 */
export const TUPAD_VALIDATION_MATRIX: readonly MatrixField[] = [
  field("tupadId", "TUPAD ID", beneficiary, true),
  field("firstName", "First name", beneficiary, true),
  field("middleName", "Middle name", beneficiary),
  field("lastName", "Last name", beneficiary, true),
  field("extensionName", "Extension name", beneficiary),
  field("sex", "Sex", beneficiary),
  field("birthdate", "Birthdate", beneficiary, false, "date", 10),
  field("contact", "Contact number", beneficiary, false, "text", 80),
  field("street", "Street", address, false, "text", 240),
  field("barangay", "Barangay", address), field("municipality", "Municipality", address), field("province", "Province", address),
  field("batchPeriod", "Batch / Period", program), field("status", "Status", program, true, "status"),
  field("daysWorked", "Days worked", program, false, "days", 6),
  field("dailyWage", "Daily wage (PHP)", program, false, "amount", 16),
  field("totalAmount", "Total amount (PHP)", program, false, "amount", 16),
  field("sourceFile", "Source file", provenance, false, "text", 240), field("sourceSheet", "Source sheet", provenance, false, "text", 240),
];
// Keep the complete field inventory for details/import planning, but never put
// trusted provenance into a manual form payload (even as hidden/disabled inputs).
export const TUPAD_MANUAL_FIELDS = TUPAD_VALIDATION_MATRIX.filter(item => item.section !== provenance);
export type TupadFormValues = Record<string, string>;

function calendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function createTupadFormSchema(requiredOverrides: Partial<Record<string, boolean>> = {}) {
  return z.object(Object.fromEntries(TUPAD_VALIDATION_MATRIX.map(item => {
    let rule = z.string().trim().max(item.maxLength, `Use ${item.maxLength} characters or fewer.`)
      .refine(value => !/[\u0000-\u001f\u007f]/.test(value), "Remove control characters.");
    if (requiredOverrides[item.name] ?? item.required) rule = rule.min(1, `${item.label} is required for this demo.`);
    if (item.rule === "status") rule = rule.refine(value => TUPAD_STATUSES.includes(value as TupadDemoRecord["status"]), "Select one of the four defined TUPAD statuses.");
    if (item.rule === "date") rule = rule.refine(value => !value || calendarDate(value), "Use a valid calendar date (YYYY-MM-DD).");
    if (item.rule === "days") rule = rule.refine(value => !value || /^\d{1,6}$/.test(value), "Use a non-negative whole number (demo limit: 6 digits).");
    if (item.rule === "amount") rule = rule.refine(value => !value || /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(value), "Use a non-negative amount with up to 2 decimal places, without commas (demo limit: 12 integer digits).");
    return [item.name, rule];
  }))).strict();
}
const completeSchema = createTupadFormSchema();
export const TUPAD_FORM_SCHEMA = z.object(Object.fromEntries(TUPAD_MANUAL_FIELDS.map(item => [item.name, completeSchema.shape[item.name]]))).strict();
export function tupadFormDefaults(record?: TupadDemoRecord | null): TupadFormValues {
  return Object.fromEntries(TUPAD_MANUAL_FIELDS.map(item => [item.name,
    record ? String(record[item.name as keyof TupadDemoRecord] ?? "") : item.name === "status" ? "Pending" : "",
  ]));
}

export function demoRecordFromForm(id: string, values: TupadFormValues): TupadDemoRecord {
  const optional = (key: string) => values[key] || null;
  return { id, demonstration: true, tupadId: values.tupadId,
    firstName: optional("firstName"), middleName: optional("middleName"), lastName: optional("lastName"), extensionName: optional("extensionName"),
    fullName: [values.firstName, values.middleName, values.lastName, values.extensionName].filter(Boolean).join(" "),
    sex: optional("sex"), birthdate: optional("birthdate"), contact: optional("contact"),
    street: optional("street"), barangay: values.barangay, municipality: values.municipality, province: optional("province"),
    batchPeriod: values.batchPeriod, status: values.status as TupadDemoRecord["status"],
    daysWorked: values.daysWorked === "" ? null : Number(values.daysWorked), dailyWage: optional("dailyWage"), totalAmount: optional("totalAmount"),
    sourceFile: null, sourceSheet: null,
  };
}

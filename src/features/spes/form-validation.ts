import { z } from "zod";
import type { RecordFormField, RecordFormValues } from "@/components/records/record-form-dialog";
import { SPES_STATUSES, type SpesDemoRecord } from "./demo-records";

type SpesField = RecordFormField & {
  name: "studentName" | "school" | "assignedEmployer" | "allowance" | "applicationStatus";
  required: boolean; maxLength: number;
  rule: "text" | "amount" | "status";
  source: "PDF §5.3 p5";
  businessApproval: "pending owner approval";
};

/** Configurable UI proposal ONLY. No office requiredness, allowance currency,
 * eligibility, rate, calculation, uniqueness or status-transition policy inferred.
 */
const fields: readonly Omit<SpesField, "source" | "businessApproval">[] = [
  { name: "studentName", label: "Student Name", section: "Student information", required: true, maxLength: 240, rule: "text" },
  { name: "school", label: "School", section: "Student information", required: false, maxLength: 240, rule: "text" },
  { name: "assignedEmployer", label: "Assigned Employer", section: "Application information", required: false, maxLength: 240, rule: "text" },
  { name: "allowance", label: "Allowance", section: "Application information", required: false, maxLength: 15, rule: "amount", inputMode: "decimal" },
  { name: "applicationStatus", label: "Application Status", section: "Application information", required: true, maxLength: 20, rule: "status", type: "select", options: SPES_STATUSES.map(value => ({ value, label: value })) },
];
export const SPES_VALIDATION_MATRIX: readonly SpesField[] = fields.map(item => ({ ...item, source: "PDF §5.3 p5", businessApproval: "pending owner approval",
  description: item.required ? "Provisionally required for this demo, not an approved office policy." : undefined,
}));

export function createSpesFormSchema(requiredOverrides: Partial<Record<SpesField["name"], boolean>> = {}) {
  return z.object(Object.fromEntries(SPES_VALIDATION_MATRIX.map(field => {
    let rule = z.string().trim().max(field.maxLength, `Use ${field.maxLength} characters or fewer.`)
      .refine(value => !/[\u0000-\u001f\u007f]/.test(value), "Remove control characters.");
    if (requiredOverrides[field.name] ?? field.required) rule = rule.min(1, `${field.label} is required for this demo.`);
    if (field.rule === "status") rule = rule.refine(value => SPES_STATUSES.includes(value as SpesDemoRecord["applicationStatus"]), "Select one of the four defined SPES statuses.");
    if (field.rule === "amount") rule = rule.refine(value => !value || /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(value), "Use a non-negative decimal with up to 12 integer digits and 2 decimal places, without commas (provisional demo limit).");
    return [field.name, rule];
  }))).strict();
}
export const SPES_FORM_SCHEMA = createSpesFormSchema();
export function spesFormDefaults(record?: SpesDemoRecord): RecordFormValues {
  return Object.fromEntries(SPES_VALIDATION_MATRIX.map(field => [field.name,
    record ? record[field.name] ?? "" : field.name === "applicationStatus" ? "Applied" : "",
  ]));
}
export function spesRecordFromForm(id: string, values: RecordFormValues): SpesDemoRecord {
  return { id, demonstration: true, studentName: values.studentName,
    school: values.school || null, assignedEmployer: values.assignedEmployer || null,
    allowance: values.allowance || null, applicationStatus: values.applicationStatus as SpesDemoRecord["applicationStatus"] };
}

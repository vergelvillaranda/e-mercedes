import { z } from "zod";
import type { RecordFormField, RecordFormValues } from "@/components/records/record-form-dialog";
import { LIVELIHOOD_STATUSES, type LivelihoodDemoRecord } from "./demo-records";

type LivelihoodField = RecordFormField & {
  name: "applicantName" | "projectType" | "dateFiled" | "assistanceAmount" | "status";
  required: boolean; maxLength: number;
  rule: "text" | "date" | "amount" | "status";
  source: "PDF §5.3 p5";
  businessApproval: "pending owner approval";
};

/** Configurable UI proposal ONLY. No office requiredness, assistance currency,
 * eligibility, rate, calculation, uniqueness or status-transition policy inferred.
 */
const fields: readonly Omit<LivelihoodField, "source" | "businessApproval">[] = [
  { name: "applicantName", label: "Applicant Name", section: "Applicant information", required: true, maxLength: 240, rule: "text" },
  { name: "projectType", label: "Project Type", section: "Applicant information", required: false, maxLength: 240, rule: "text" },
  { name: "assistanceAmount", label: "Assistance Amount", section: "Application information", required: false, maxLength: 15, rule: "amount", inputMode: "decimal" },
  { name: "dateFiled", label: "Date Filed", section: "Application information", required: false, maxLength: 10, rule: "date", type: "date" },
  { name: "status", label: "Status", section: "Application information", required: true, maxLength: 20, rule: "status", type: "select", options: LIVELIHOOD_STATUSES.map(value => ({ value, label: value })) },
];
export const LIVELIHOOD_VALIDATION_MATRIX: readonly LivelihoodField[] = fields.map(item => ({ ...item, source: "PDF §5.3 p5", businessApproval: "pending owner approval",
  description: item.required ? "Provisionally required for this demo, not an approved office policy." : undefined,
}));

export function createLivelihoodFormSchema(requiredOverrides: Partial<Record<LivelihoodField["name"], boolean>> = {}) {
  return z.object(Object.fromEntries(LIVELIHOOD_VALIDATION_MATRIX.map(field => {
    let rule = z.string().trim().max(field.maxLength, `Use ${field.maxLength} characters or fewer.`)
      .refine(value => !/[\u0000-\u001f\u007f]/.test(value), "Remove control characters.");
    if (requiredOverrides[field.name] ?? field.required) rule = rule.min(1, `${field.label} is required for this demo.`);
    if (field.rule === "status") rule = rule.refine(value => LIVELIHOOD_STATUSES.includes(value as LivelihoodDemoRecord["status"]), "Select one of the four defined Livelihood statuses.");
    // Exact date-only calendar values, not timezone-shifted instants. No implied
    // filing deadline, future-date restriction or eligibility/approval policy.
    if (field.rule === "date") rule = rule.refine(value => !value || (!value.startsWith("0000-") && z.iso.date().safeParse(value).success), "Use a valid calendar date (YYYY-MM-DD, years 0001–9999).");
    if (field.rule === "amount") rule = rule.refine(value => !value || /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(value), "Use a non-negative decimal with up to 12 integer digits and 2 decimal places, without commas (provisional demo limit).");
    return [field.name, rule];
  }))).strict();
}
export const LIVELIHOOD_FORM_SCHEMA = createLivelihoodFormSchema();
export function livelihoodFormDefaults(record?: LivelihoodDemoRecord): RecordFormValues {
  return Object.fromEntries(LIVELIHOOD_VALIDATION_MATRIX.map(field => [field.name,
    record ? record[field.name] ?? "" : field.name === "status" ? "Pending" : "",
  ]));
}
export function livelihoodRecordFromForm(id: string, values: RecordFormValues): LivelihoodDemoRecord {
  return { id, demonstration: true, applicantName: values.applicantName,
    projectType: values.projectType || null, dateFiled: values.dateFiled || null,
    assistanceAmount: values.assistanceAmount || null, status: values.status as LivelihoodDemoRecord["status"] };
}

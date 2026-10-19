import { z } from "zod";
import type { RecordFormField, RecordFormValues } from "@/components/records/record-form-dialog";
import { GIP_STATUSES, type GipDemoRecord } from "./demo-records";

type GipField = RecordFormField & {
  name: "internName" | "assignedOffice" | "startDate" | "monthlyAllowance" | "status";
  required: boolean; maxLength: number;
  rule: "text" | "date" | "amount" | "status";
  source: "PDF §5.3 p5";
  businessApproval: "pending owner approval";
};

/** Configurable UI proposal ONLY. No office requiredness, allowance currency,
 * eligibility, rate, calculation, uniqueness or status-transition policy inferred.
 */
const fields: readonly Omit<GipField, "source" | "businessApproval">[] = [
  { name: "internName", label: "Intern Name", section: "Intern information", required: true, maxLength: 240, rule: "text" },
  { name: "assignedOffice", label: "Assigned Office", section: "Intern information", required: false, maxLength: 240, rule: "text" },
  { name: "monthlyAllowance", label: "Monthly Allowance", section: "Internship information", required: false, maxLength: 15, rule: "amount", inputMode: "decimal" },
  { name: "startDate", label: "Start Date", section: "Internship information", required: false, maxLength: 10, rule: "date", type: "date" },
  { name: "status", label: "Status", section: "Internship information", required: true, maxLength: 20, rule: "status", type: "select", options: GIP_STATUSES.map(value => ({ value, label: value })) },
];
export const GIP_VALIDATION_MATRIX: readonly GipField[] = fields.map(item => ({ ...item, source: "PDF §5.3 p5", businessApproval: "pending owner approval",
  description: item.required ? "Provisionally required for this demo, not an approved office policy." : undefined,
}));

export function createGipFormSchema(requiredOverrides: Partial<Record<GipField["name"], boolean>> = {}) {
  return z.object(Object.fromEntries(GIP_VALIDATION_MATRIX.map(field => {
    let rule = z.string().trim().max(field.maxLength, `Use ${field.maxLength} characters or fewer.`)
      .refine(value => !/[\u0000-\u001f\u007f]/.test(value), "Remove control characters.");
    if (requiredOverrides[field.name] ?? field.required) rule = rule.min(1, `${field.label} is required for this demo.`);
    if (field.rule === "status") rule = rule.refine(value => GIP_STATUSES.includes(value as GipDemoRecord["status"]), "Select one of the three defined GIP statuses.");
    // Exact date-only calendar values, not timezone-shifted instants. No implied
    // filing deadline, future-date restriction or eligibility/approval policy.
    if (field.rule === "date") rule = rule.refine(value => !value || (!value.startsWith("0000-") && z.iso.date().safeParse(value).success), "Use a valid calendar date (YYYY-MM-DD, years 0001–9999).");
    if (field.rule === "amount") rule = rule.refine(value => !value || /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(value), "Use a non-negative decimal with up to 12 integer digits and 2 decimal places, without commas (provisional demo limit).");
    return [field.name, rule];
  }))).strict();
}
export const GIP_FORM_SCHEMA = createGipFormSchema();
export function gipFormDefaults(record?: GipDemoRecord): RecordFormValues {
  return Object.fromEntries(GIP_VALIDATION_MATRIX.map(field => [field.name,
    record ? record[field.name] ?? "" : field.name === "status" ? "Onboarding" : "",
  ]));
}
export function gipRecordFromForm(id: string, values: RecordFormValues): GipDemoRecord {
  return { id, demonstration: true, internName: values.internName,
    assignedOffice: values.assignedOffice || null, startDate: values.startDate || null,
    monthlyAllowance: values.monthlyAllowance || null, status: values.status as GipDemoRecord["status"] };
}

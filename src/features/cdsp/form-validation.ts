import { z } from "zod";
import type { RecordFormField, RecordFormValues } from "@/components/records/record-form-dialog";
import { CDSP_STATUSES, type CdspDemoRecord } from "./demo-records";

type CdspField = RecordFormField & {
  name: "beneficiaryGroup" | "activity" | "activityDate" | "budget" | "status";
  required: boolean; maxLength: number;
  rule: "text" | "date" | "amount" | "status";
  source: "PDF §5.3 p5";
  businessApproval: "pending owner approval";
};

/** Configurable UI proposal ONLY. No office requiredness, budget currency,
 * eligibility, rate, calculation, uniqueness or status-transition policy inferred.
 */
const fields: readonly Omit<CdspField, "source" | "businessApproval">[] = [
  { name: "beneficiaryGroup", label: "Beneficiary/Group", section: "Beneficiary/group information", required: true, maxLength: 240, rule: "text" },
  { name: "activity", label: "Activity", section: "Beneficiary information", required: false, maxLength: 240, rule: "text" },
  { name: "budget", label: "Budget", section: "Activity information", required: false, maxLength: 15, rule: "amount", inputMode: "decimal" },
  { name: "activityDate", label: "Date", section: "Activity information", required: false, maxLength: 10, rule: "date", type: "date" },
  { name: "status", label: "Status", section: "Activity information", required: true, maxLength: 20, rule: "status", type: "select", options: CDSP_STATUSES.map(value => ({ value, label: value })) },
];
export const CDSP_VALIDATION_MATRIX: readonly CdspField[] = fields.map(item => ({ ...item, source: "PDF §5.3 p5", businessApproval: "pending owner approval",
  description: item.required ? "Provisionally required for this demo, not an approved office policy." : undefined,
}));

export function createCdspFormSchema(requiredOverrides: Partial<Record<CdspField["name"], boolean>> = {}) {
  return z.object(Object.fromEntries(CDSP_VALIDATION_MATRIX.map(field => {
    let rule = z.string().trim().max(field.maxLength, `Use ${field.maxLength} characters or fewer.`)
      .refine(value => !/[\u0000-\u001f\u007f]/.test(value), "Remove control characters.");
    if (requiredOverrides[field.name] ?? field.required) rule = rule.min(1, `${field.label} is required for this demo.`);
    if (field.rule === "status") rule = rule.refine(value => CDSP_STATUSES.includes(value as CdspDemoRecord["status"]), "Select one of the four defined CDSP statuses.");
    // Exact date-only calendar values, not timezone-shifted instants. No implied
    // filing deadline, future-date restriction or eligibility/approval policy.
    if (field.rule === "date") rule = rule.refine(value => !value || (!value.startsWith("0000-") && z.iso.date().safeParse(value).success), "Use a valid calendar date (YYYY-MM-DD, years 0001–9999).");
    if (field.rule === "amount") rule = rule.refine(value => !value || /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(value), "Use a non-negative decimal with up to 12 integer digits and 2 decimal places, without commas (provisional demo limit).");
    return [field.name, rule];
  }))).strict();
}
export const CDSP_FORM_SCHEMA = createCdspFormSchema();
export function cdspFormDefaults(record?: CdspDemoRecord): RecordFormValues {
  return Object.fromEntries(CDSP_VALIDATION_MATRIX.map(field => [field.name,
    record ? record[field.name] ?? "" : field.name === "status" ? "Proposed" : "",
  ]));
}
export function cdspRecordFromForm(id: string, values: RecordFormValues): CdspDemoRecord {
  return { id, demonstration: true, beneficiaryGroup: values.beneficiaryGroup,
    activity: values.activity || null, activityDate: values.activityDate || null,
    budget: values.budget || null, status: values.status as CdspDemoRecord["status"] };
}

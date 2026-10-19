import { z } from "zod";
import type { RecordFormField, RecordFormValues } from "@/components/records/record-form-dialog";
import { TESDA_STATUSES, type TesdaDemoRecord } from "./demo-records";

type TesdaField = RecordFormField & {
  name: "traineeName" | "course" | "trainingProvider" | "schedule" | "status";
  required: boolean; maxLength: number;
  rule: "text" | "schedule" | "status";
  source: "PDF §5.3 p5";
  businessApproval: "pending owner approval";
};

/** Provisional UI/storage contract, NOT an official TESDA business policy.
 * Schedule is descriptive text, never a parsed date, attendance calendar,
 * duration, eligibility rule or certification/verification instruction.
 */
const fields: readonly Omit<TesdaField, "source" | "businessApproval">[] = [
  { name: "traineeName", label: "Trainee Name", section: "Trainee information", required: true, maxLength: 240, rule: "text" },
  { name: "course", label: "Course", section: "Training information", required: false, maxLength: 240, rule: "text" },
  { name: "trainingProvider", label: "Training Provider", section: "Training information", required: false, maxLength: 240, rule: "text" },
  { name: "schedule", label: "Schedule", section: "Training information", required: false, maxLength: 240, rule: "schedule" },
  { name: "status", label: "Status", section: "Training information", required: true, maxLength: 20, rule: "status", type: "select", options: TESDA_STATUSES.map(value => ({ value, label: value })) },
];
export const TESDA_VALIDATION_MATRIX: readonly TesdaField[] = fields.map(item => ({ ...item, source: "PDF §5.3 p5", businessApproval: "pending owner approval",
  description: item.required ? "Provisionally required for this demo, not an approved office policy." : undefined,
}));

export function createTesdaFormSchema(requiredOverrides: Partial<Record<TesdaField["name"], boolean>> = {}) {
  return z.object(Object.fromEntries(TESDA_VALIDATION_MATRIX.map(field => {
    let rule = z.string().trim().max(field.maxLength, `Use ${field.maxLength} characters or fewer.`)
      .refine(value => !/[\u0000-\u001f\u007f\u2028\u2029]/.test(value), "Use single-line text without control characters.");
    if (requiredOverrides[field.name] ?? field.required) rule = rule.min(1, `${field.label} is required for this demo.`);
    if (field.rule === "status") rule = rule.refine(value => TESDA_STATUSES.includes(value as TesdaDemoRecord["status"]), "Select one of the four defined TESDA statuses.");
    // Schedule preserves descriptive text after edge trimming. No automatic
    // parsing, timezone conversion, recurrence or attendance calculation.
    return [field.name, rule];
  }))).strict();
}
export const TESDA_FORM_SCHEMA = createTesdaFormSchema();
export function tesdaFormDefaults(record?: TesdaDemoRecord): RecordFormValues {
  return Object.fromEntries(TESDA_VALIDATION_MATRIX.map(field => [field.name,
    record ? record[field.name] ?? "" : field.name === "status" ? "Enrolled" : "",
  ]));
}
export function tesdaRecordFromForm(id: string, values: RecordFormValues): TesdaDemoRecord {
  return { id, demonstration: true, traineeName: values.traineeName,
    course: values.course || null, trainingProvider: values.trainingProvider || null,
    schedule: values.schedule || null, status: values.status as TesdaDemoRecord["status"] };
}

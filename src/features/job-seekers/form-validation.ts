import { z } from "zod";
import type { RecordFormField, RecordFormValues } from "@/components/records/record-form-dialog";
import { JOB_SEEKERS_STATUSES, type JobSeekerDemoRecord } from "./demo-records";

type JobSeekerField = RecordFormField & {
  name: "fullName" | "skillField" | "dateRegistered" | "contact" | "status";
  required: boolean; maxLength: number;
  rule: "text" | "date" | "contact" | "status";
  source: "PDF §5.3 p5";
  businessApproval: "pending owner approval";
};

/** Provisional technical limits, not official office policy. No eligibility,
 * phone-only format, skill vocabulary, person matching or referral rules inferred.
 */
const fields: readonly Omit<JobSeekerField, "source" | "businessApproval">[] = [
  { name: "fullName", label: "Full Name", section: "Job-seeker information", required: true, maxLength: 240, rule: "text" },
  { name: "skillField", label: "Skill/Field", section: "Job-seeker information", required: false, maxLength: 240, rule: "text" },
  { name: "contact", label: "Contact", section: "Job-seeker information", required: false, maxLength: 80, rule: "contact" },
  { name: "dateRegistered", label: "Date Registered", section: "Registration information", required: false, maxLength: 10, rule: "date", type: "date" },
  { name: "status", label: "Status", section: "Registration information", required: true, maxLength: 20, rule: "status", type: "select", options: JOB_SEEKERS_STATUSES.map(value => ({ value, label: value })) },
];
export const JOB_SEEKERS_VALIDATION_MATRIX: readonly JobSeekerField[] = fields.map(item => ({ ...item, source: "PDF §5.3 p5", businessApproval: "pending owner approval",
  description: item.required ? "Provisionally required for this demo, not an approved office policy." : undefined,
}));

export function createJobSeekerFormSchema(requiredOverrides: Partial<Record<JobSeekerField["name"], boolean>> = {}) {
  return z.object(Object.fromEntries(JOB_SEEKERS_VALIDATION_MATRIX.map(field => {
    let rule = z.string().trim().max(field.maxLength, `Use ${field.maxLength} characters or fewer.`)
      .refine(value => !/[\u0000-\u001f\u007f\u2028\u2029]/.test(value), "Use single-line text without control characters.");
    if (requiredOverrides[field.name] ?? field.required) rule = rule.min(1, `${field.label} is required for this demo.`);
    if (field.rule === "status") rule = rule.refine(value => JOB_SEEKERS_STATUSES.includes(value as JobSeekerDemoRecord["status"]), "Select one of the four defined Job Seekers statuses.");
    // Exact date-only calendar values, not timezone-shifted instants. No implied
    // filing deadline, future-date restriction or eligibility/approval policy.
    if (field.rule === "date") rule = rule.refine(value => !value || (!value.startsWith("0000-") && z.iso.date().safeParse(value).success), "Use a valid calendar date (YYYY-MM-DD, years 0001–9999).");
    // Contact remains text: preserve leading zeros, prefixes and extensions.
    // No phone/email verification or fixed national format is assumed.
    return [field.name, rule];
  }))).strict();
}
export const JOB_SEEKERS_FORM_SCHEMA = createJobSeekerFormSchema();
export function jobSeekerFormDefaults(record?: JobSeekerDemoRecord): RecordFormValues {
  return Object.fromEntries(JOB_SEEKERS_VALIDATION_MATRIX.map(field => [field.name,
    record ? record[field.name] ?? "" : field.name === "status" ? "Registered" : "",
  ]));
}
export function jobSeekerRecordFromForm(id: string, values: RecordFormValues): JobSeekerDemoRecord {
  return { id, demonstration: true, fullName: values.fullName,
    skillField: values.skillField || null, dateRegistered: values.dateRegistered || null,
    contact: values.contact || null, status: values.status as JobSeekerDemoRecord["status"] };
}

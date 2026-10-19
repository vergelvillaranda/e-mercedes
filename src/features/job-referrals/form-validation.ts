import { z } from "zod";
import type { RecordFormField, RecordFormValues } from "@/components/records/record-form-dialog";
import { JOB_REFERRALS_STATUSES, type JobReferralDemoRecord } from "./demo-records";

type JobReferralField = RecordFormField & {
  name: "applicantName" | "employer" | "dateIssued" | "position" | "status";
  required: boolean; maxLength: number;
  rule: "text" | "date" | "position" | "status";
  source: "PDF §5.3 p5";
  businessApproval: "pending owner approval";
};

/** Provisional technical limits, not official office policy. No eligibility,
 * hiring verification, person matching or status-transition rules inferred.
 */
const fields: readonly Omit<JobReferralField, "source" | "businessApproval">[] = [
  { name: "applicantName", label: "Applicant Name", section: "Job-referral information", required: true, maxLength: 240, rule: "text" },
  { name: "employer", label: "Employer", section: "Job-referral information", required: false, maxLength: 240, rule: "text" },
  { name: "position", label: "Position", section: "Job-referral information", required: false, maxLength: 240, rule: "text" },
  { name: "dateIssued", label: "Date Issued", section: "Referral information", required: false, maxLength: 10, rule: "date", type: "date" },
  { name: "status", label: "Status", section: "Referral information", required: true, maxLength: 20, rule: "status", type: "select", options: JOB_REFERRALS_STATUSES.map(value => ({ value, label: value })) },
];
export const JOB_REFERRALS_VALIDATION_MATRIX: readonly JobReferralField[] = fields.map(item => ({ ...item, source: "PDF §5.3 p5", businessApproval: "pending owner approval",
  description: item.required ? "Provisionally required for this demo, not an approved office policy." : undefined,
}));

export function createJobReferralFormSchema(requiredOverrides: Partial<Record<JobReferralField["name"], boolean>> = {}) {
  return z.object(Object.fromEntries(JOB_REFERRALS_VALIDATION_MATRIX.map(field => {
    let rule = z.string().trim().max(field.maxLength, `Use ${field.maxLength} characters or fewer.`)
      .refine(value => !/[\u0000-\u001f\u007f\u2028\u2029]/.test(value), "Use single-line text without control characters.");
    if (requiredOverrides[field.name] ?? field.required) rule = rule.min(1, `${field.label} is required for this demo.`);
    if (field.rule === "status") rule = rule.refine(value => JOB_REFERRALS_STATUSES.includes(value as JobReferralDemoRecord["status"]), "Select one of the four defined Job Referrals statuses.");
    // Exact date-only calendar values, not timezone-shifted instants. No implied
    // filing deadline, future-date restriction or eligibility/approval policy.
    if (field.rule === "date") rule = rule.refine(value => !value || (!value.startsWith("0000-") && z.iso.date().safeParse(value).success), "Use a valid calendar date (YYYY-MM-DD, years 0001–9999).");
    return [field.name, rule];
  }))).strict();
}
export const JOB_REFERRALS_FORM_SCHEMA = createJobReferralFormSchema();
export function jobReferralFormDefaults(record?: JobReferralDemoRecord): RecordFormValues {
  return Object.fromEntries(JOB_REFERRALS_VALIDATION_MATRIX.map(field => [field.name,
    record ? record[field.name] ?? "" : field.name === "status" ? "Issued" : "",
  ]));
}
export function jobReferralRecordFromForm(id: string, values: RecordFormValues): JobReferralDemoRecord {
  return { id, demonstration: true, applicantName: values.applicantName,
    employer: values.employer || null, dateIssued: values.dateIssued || null,
    position: values.position || null, status: values.status as JobReferralDemoRecord["status"] };
}

import { z } from "zod";
import { JOB_REFERRALS_STATUSES } from "../demo-records";
import { JOB_REFERRALS_FORM_SCHEMA, JOB_REFERRALS_VALIDATION_MATRIX } from "../form-validation";

/** Reuse the provisional UI baseline; this does not approve office policies. */
export const JOB_REFERRALS_PERSISTENCE_FIELD_MODEL = JOB_REFERRALS_VALIDATION_MATRIX.map(field => ({
  field: field.name,
  databaseType: field.rule === "date" ? "date (YYYY-MM-DD string)" : field.rule === "status" ? "app.job_referrals_status" : `varchar(${field.maxLength})`,
  requiredness: field.required ? "provisionally required" : "optional",
  ownerApproval: "required before live activation",
}));
export const applicationValuesSchema = JOB_REFERRALS_FORM_SCHEMA;
// Omitted update reference preserves the existing link; explicit null clears it.
// Both link creation and changing/removing an existing link require seeker scope.
export const createApplicationSchema = z.object({ submissionId: z.uuid(), values: applicationValuesSchema, jobSeekerId: z.uuid().nullable().optional() }).strict();
export const updateApplicationSchema = z.object({
  id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646), values: applicationValuesSchema, jobSeekerId: z.uuid().nullable().optional(),
}).strict();
export const listSchema = z.object({
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(10),
  search: z.string().trim().max(240).default(""),
  status: z.enum(JOB_REFERRALS_STATUSES).optional(),
  sort: z.enum(["createdAt", "applicantName", "employer", "dateIssued", "position", "status"]).default("createdAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
}).strict();
export function applicationValues(values: z.infer<typeof applicationValuesSchema>) {
  return {
    applicantName: values.applicantName, employer: values.employer || null,
    dateIssued: values.dateIssued || null, position: values.position || null,
    status: values.status as typeof JOB_REFERRALS_STATUSES[number],
  };
}

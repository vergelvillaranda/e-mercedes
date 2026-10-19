import { z } from "zod";
import { JOB_SEEKERS_STATUSES } from "../demo-records";
import { JOB_SEEKERS_FORM_SCHEMA, JOB_SEEKERS_VALIDATION_MATRIX } from "../form-validation";

/** Reuse the provisional UI baseline; this does not approve office policies. */
export const JOB_SEEKERS_PERSISTENCE_FIELD_MODEL = JOB_SEEKERS_VALIDATION_MATRIX.map(field => ({
  field: field.name,
  databaseType: field.rule === "date" ? "date (YYYY-MM-DD string)" : field.rule === "status" ? "app.job_seekers_status" : `varchar(${field.maxLength})`,
  requiredness: field.required ? "provisionally required" : "optional",
  ownerApproval: "required before live activation",
}));
export const applicationValuesSchema = JOB_SEEKERS_FORM_SCHEMA;
export const createApplicationSchema = z.object({ submissionId: z.uuid(), values: applicationValuesSchema }).strict();
export const updateApplicationSchema = z.object({
  id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646), values: applicationValuesSchema,
}).strict();
export const listSchema = z.object({
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(10),
  search: z.string().trim().max(240).default(""),
  status: z.enum(JOB_SEEKERS_STATUSES).optional(),
  sort: z.enum(["createdAt", "fullName", "skillField", "dateRegistered", "contact", "status"]).default("createdAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
}).strict();
export function applicationValues(values: z.infer<typeof applicationValuesSchema>) {
  return {
    fullName: values.fullName, skillField: values.skillField || null,
    dateRegistered: values.dateRegistered || null, contact: values.contact || null,
    status: values.status as typeof JOB_SEEKERS_STATUSES[number],
  };
}

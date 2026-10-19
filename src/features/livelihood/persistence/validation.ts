import { z } from "zod";
import { LIVELIHOOD_STATUSES } from "../demo-records";
import { LIVELIHOOD_FORM_SCHEMA, LIVELIHOOD_VALIDATION_MATRIX } from "../form-validation";

/** Reuse the provisional UI baseline; this does not approve office policies. */
export const LIVELIHOOD_PERSISTENCE_FIELD_MODEL = LIVELIHOOD_VALIDATION_MATRIX.map(field => ({
  field: field.name,
  databaseType: field.rule === "date" ? "date (YYYY-MM-DD string)" : field.rule === "amount" ? "numeric (exact string; checked scale/range)" : field.rule === "status" ? "app.livelihood_status" : `varchar(${field.maxLength})`,
  requiredness: field.required ? "provisionally required" : "optional",
  ownerApproval: "required before live activation",
}));
export const applicationValuesSchema = LIVELIHOOD_FORM_SCHEMA;
export const createApplicationSchema = z.object({ submissionId: z.uuid(), values: applicationValuesSchema }).strict();
export const updateApplicationSchema = z.object({
  id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646), values: applicationValuesSchema,
}).strict();
export const listSchema = z.object({
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(10),
  search: z.string().trim().max(240).default(""),
  status: z.enum(LIVELIHOOD_STATUSES).optional(),
  sort: z.enum(["createdAt", "applicantName", "projectType", "dateFiled", "assistanceAmount", "status"]).default("createdAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
}).strict();
export function applicationValues(values: z.infer<typeof applicationValuesSchema>) {
  return {
    applicantName: values.applicantName, projectType: values.projectType || null,
    dateFiled: values.dateFiled || null, assistanceAmount: values.assistanceAmount || null,
    status: values.status as typeof LIVELIHOOD_STATUSES[number],
  };
}

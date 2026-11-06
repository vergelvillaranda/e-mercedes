import { z } from "zod";
import { SPES_STATUSES } from "../demo-records";
import { SPES_FORM_SCHEMA, SPES_VALIDATION_MATRIX } from "../form-validation";

/** Reuse the provisional UI baseline; this does not approve office policies. */
export const SPES_PERSISTENCE_FIELD_MODEL = SPES_VALIDATION_MATRIX.map(field => ({
  field: field.name,
  databaseType: field.rule === "amount" ? "numeric (exact string; checked scale/range)" : field.rule === "status" ? "app.spes_status" : `varchar(${field.maxLength})`,
  requiredness: field.required ? "provisionally required" : "optional",
  ownerApproval: "required before live activation",
}));
export const applicationValuesSchema = SPES_FORM_SCHEMA;
export const createApplicationSchema = z.object({ submissionId: z.uuid(), values: applicationValuesSchema }).strict();
export const updateApplicationSchema = z.object({
  id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646), values: applicationValuesSchema,
}).strict();
export const listSchema = z.object({
  directory: z.enum(["Applicants", "Beneficiaries"]).optional(),
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(10),
  search: z.string().trim().max(240).default(""),
  applicationStatus: z.enum(SPES_STATUSES).optional(),
  sort: z.enum(["createdAt", "studentName", "school", "assignedEmployer", "allowance", "applicationStatus"]).default("createdAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
}).strict();
export function applicationValues(values: z.infer<typeof applicationValuesSchema>) {
  return {
    studentName: values.studentName, school: values.school || null,
    assignedEmployer: values.assignedEmployer || null, allowance: values.allowance || null,
    applicationStatus: values.applicationStatus as typeof SPES_STATUSES[number],
  };
}

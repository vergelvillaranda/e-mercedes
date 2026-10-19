import { z } from "zod";
import { GIP_STATUSES } from "../demo-records";
import { GIP_FORM_SCHEMA, GIP_VALIDATION_MATRIX } from "../form-validation";

/** Reuse the provisional UI baseline; this does not approve office policies. */
export const GIP_PERSISTENCE_FIELD_MODEL = GIP_VALIDATION_MATRIX.map(field => ({
  field: field.name,
  databaseType: field.rule === "date" ? "date (YYYY-MM-DD string)" : field.rule === "amount" ? "numeric (exact string; checked scale/range)" : field.rule === "status" ? "app.gip_status" : `varchar(${field.maxLength})`,
  requiredness: field.required ? "provisionally required" : "optional",
  ownerApproval: "required before live activation",
}));
export const applicationValuesSchema = GIP_FORM_SCHEMA;
export const createApplicationSchema = z.object({ submissionId: z.uuid(), values: applicationValuesSchema }).strict();
export const updateApplicationSchema = z.object({
  id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646), values: applicationValuesSchema,
}).strict();
export const listSchema = z.object({
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(10),
  search: z.string().trim().max(240).default(""),
  status: z.enum(GIP_STATUSES).optional(),
  sort: z.enum(["createdAt", "internName", "assignedOffice", "startDate", "monthlyAllowance", "status"]).default("createdAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
}).strict();
export function applicationValues(values: z.infer<typeof applicationValuesSchema>) {
  return {
    internName: values.internName, assignedOffice: values.assignedOffice || null,
    startDate: values.startDate || null, monthlyAllowance: values.monthlyAllowance || null,
    status: values.status as typeof GIP_STATUSES[number],
  };
}

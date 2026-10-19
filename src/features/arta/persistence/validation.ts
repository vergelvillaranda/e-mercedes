import { z } from "zod";
import { ARTA_STATUSES } from "../demo-records";
import { ARTA_FORM_SCHEMA, ARTA_VALIDATION_MATRIX } from "../form-validation";

/** Reuse the provisional UI baseline; this does not approve office policies. */
export const ARTA_PERSISTENCE_FIELD_MODEL = ARTA_VALIDATION_MATRIX.map(field => ({
  field: field.name,
  databaseType: field.rule === "month" ? "varchar(7) (YYYY-MM string; checked year/month)" : field.rule === "days" ? "integer (nullable; nonnegative)" : field.rule === "status" ? "app.arta_status" : `varchar(${field.maxLength})`,
  requiredness: field.required ? "provisionally required" : "optional",
  ownerApproval: "required before live activation",
}));
export const applicationValuesSchema = ARTA_FORM_SCHEMA;
export const createApplicationSchema = z.object({ submissionId: z.uuid(), values: applicationValuesSchema }).strict();
export const updateApplicationSchema = z.object({
  id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646), values: applicationValuesSchema,
}).strict();
export const listSchema = z.object({
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(10),
  search: z.string().trim().max(240).default(""),
  status: z.enum(ARTA_STATUSES).optional(),
  sort: z.enum(["createdAt", "serviceTransaction", "targetProcessingDays", "reportingMonth", "actualDays", "status"]).default("createdAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
}).strict();
export function applicationValues(values: z.infer<typeof applicationValuesSchema>) {
  return {
    serviceTransaction: values.serviceTransaction, targetProcessingDays: values.targetProcessingDays === "" ? null : Number(values.targetProcessingDays),
    reportingMonth: values.reportingMonth || null, actualDays: values.actualDays === "" ? null : Number(values.actualDays),
    status: values.status as typeof ARTA_STATUSES[number],
  };
}

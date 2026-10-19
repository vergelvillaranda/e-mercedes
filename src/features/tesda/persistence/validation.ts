import { z } from "zod";
import { TESDA_STATUSES } from "../demo-records";
import { TESDA_FORM_SCHEMA, TESDA_VALIDATION_MATRIX } from "../form-validation";

/** Reuse the provisional UI baseline; this does not approve office policies. */
export const TESDA_PERSISTENCE_FIELD_MODEL = TESDA_VALIDATION_MATRIX.map(field => ({
  field: field.name,
  databaseType: field.rule === "status" ? "app.tesda_status" : `varchar(${field.maxLength})`,
  requiredness: field.required ? "provisionally required" : "optional",
  ownerApproval: "required before live activation",
}));
export const applicationValuesSchema = TESDA_FORM_SCHEMA;
export const createApplicationSchema = z.object({ submissionId: z.uuid(), values: applicationValuesSchema }).strict();
export const updateApplicationSchema = z.object({
  id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646), values: applicationValuesSchema,
}).strict();
export const listSchema = z.object({
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(10),
  search: z.string().trim().max(240).default(""),
  status: z.enum(TESDA_STATUSES).optional(),
  sort: z.enum(["createdAt", "traineeName", "course", "trainingProvider", "schedule", "status"]).default("createdAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
}).strict();
export function applicationValues(values: z.infer<typeof applicationValuesSchema>) {
  return {
    traineeName: values.traineeName, course: values.course || null,
    trainingProvider: values.trainingProvider || null, schedule: values.schedule || null,
    status: values.status as typeof TESDA_STATUSES[number],
  };
}

import { z } from "zod";
import { OFW_STATUSES } from "../demo-records";
import { OFW_FORM_SCHEMA, OFW_VALIDATION_MATRIX } from "../form-validation";

/** Reuse the provisional UI baseline; this does not approve office policies. */
export const OFW_PERSISTENCE_FIELD_MODEL = OFW_VALIDATION_MATRIX.map(field => ({
  field: field.name,
  databaseType: field.rule === "status" ? "app.ofw_status" : `varchar(${field.maxLength})`,
  requiredness: field.required ? "provisionally required" : "optional",
  ownerApproval: "required before live activation",
}));
export const applicationValuesSchema = OFW_FORM_SCHEMA;
export const createApplicationSchema = z.object({ submissionId: z.uuid(), values: applicationValuesSchema }).strict();
export const updateApplicationSchema = z.object({
  id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646), values: applicationValuesSchema,
}).strict();
export const listSchema = z.object({
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(10),
  search: z.string().trim().max(240).default(""),
  status: z.enum(OFW_STATUSES).optional(),
  sort: z.enum(["createdAt", "applicantName", "destinationCountry", "recruitmentAgency", "contact", "status"]).default("createdAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
}).strict();
export function applicationValues(values: z.infer<typeof applicationValuesSchema>) {
  return {
    applicantName: values.applicantName, destinationCountry: values.destinationCountry || null,
    recruitmentAgency: values.recruitmentAgency || null, contact: values.contact || null,
    status: values.status as typeof OFW_STATUSES[number],
  };
}

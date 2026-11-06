import { z } from "zod";
import { SPES_STATUSES } from "../demo-records";
import { SPES_VALIDATION_MATRIX } from "../form-validation";
import { SPES_LIVE_VALUES } from "../fields";

/** Reuse the provisional UI baseline; this does not approve office policies. */
export const SPES_PERSISTENCE_FIELD_MODEL = SPES_VALIDATION_MATRIX.map(field => ({
  field: field.name,
  databaseType: field.rule === "amount" ? "numeric (exact string; checked scale/range)" : field.rule === "status" ? "app.spes_status" : `varchar(${field.maxLength})`,
  requiredness: field.required ? "provisionally required" : "optional",
  ownerApproval: "required before live activation",
}));
export const applicationValuesSchema = SPES_LIVE_VALUES;
export const createApplicationSchema = z.object({ submissionId: z.uuid(), values: applicationValuesSchema }).strict();
export const updateApplicationSchema = z.object({
  id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646), values: applicationValuesSchema,
}).strict();
export const listSchema = z.object({
  directory: z.enum(["Applicants", "Beneficiaries"]).optional(),
  year:z.number().int().min(1900).max(9999).optional(),
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(10),
  search: z.string().trim().max(240).default(""),
  applicationStatus: z.enum([...SPES_STATUSES,"unrecorded"]).optional(),
  sort: z.enum(["createdAt", "studentName", "school", "assignedEmployer", "allowance", "applicationStatus","programYear"]).default("createdAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
}).strict();
export function applicationValues(values: z.infer<typeof applicationValuesSchema>) {
  return {
    studentName: values.studentName, school: values.school || null,
    assignedEmployer: values.assignedEmployer || null, allowance: values.allowance || null,
    applicationStatus: (values.applicationStatus||null) as typeof SPES_STATUSES[number]|null,
    directory:values.directory as "Applicants"|"Beneficiaries",programYear:values.programYear?Number(values.programYear):null,
    ...Object.fromEntries(["course","yearLevel","contact","gender","age","address","barangay","parentsOccupation","parentsIncome","familyAbroad"].map(key=>[key,values[key]||null])),
  };
}

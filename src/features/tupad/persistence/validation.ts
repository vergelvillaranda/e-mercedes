import { z } from "zod";
import { TUPAD_STATUSES } from "../demo-records";
import { createTupadFormSchema, TUPAD_VALIDATION_MATRIX } from "../form-validation";

/** PROPOSED, isolated-only contract. Not approved PESO requiredness/policy.
 * A participation is not a person: neither names nor tupadId are unique here.
 * Provenance belongs to a future trusted importer, never the manual form payload.
 */
export const TUPAD_PERSISTENCE_FIELD_MODEL = TUPAD_VALIDATION_MATRIX.map(field => ({
  field: field.name,
  databaseType: field.rule === "date" ? "date" : field.rule === "days" ? "integer" : field.rule === "amount" ? "numeric (exact string; checked scale/range)" : field.rule === "status" ? "app.tupad_status" : `varchar(${field.maxLength})`,
  manual: field.section === "Historical provenance" ? "system managed; rejected in manual input" : field.required ? "provisionally required" : "optional",
  historicalRegistry: field.section === "Historical provenance" ? "required source metadata" : ["daysWorked", "dailyWage", "totalAmount"].includes(field.name) ? "absent; never invented" : field.name === "status" ? "Pending" : "nullable",
  historicalPayroll: field.section === "Historical provenance" ? "required source metadata" : field.name === "status" ? "positive total: Released; missing: Pending; zero/invalid: review" : "nullable; validate supplied values",
  ownerApproval: "required before live activation",
}));

const manualFields = TUPAD_VALIDATION_MATRIX.filter(field => field.section !== "Historical provenance");
const demoBaseline = createTupadFormSchema();
export const manualValuesSchema = z.object(Object.fromEntries(manualFields.map(field => [field.name, demoBaseline.shape[field.name]]))).strict();
const relaxed = createTupadFormSchema(Object.fromEntries(manualFields.map(field => [field.name, false])));
const historicalValuesSchema = z.object(Object.fromEntries(manualFields.filter(field => field.name !== "status")
  .map(field => [field.name, relaxed.shape[field.name].default("")]))).strict();
const sourceLabel = z.string().min(1).max(240).refine(value => value.trim().length > 0 && !/[\u0000-\u001f\u007f]/.test(value));
export const provenanceSchema = z.object({
  sourceFile: sourceLabel, sourceSheet: sourceLabel, sourceRow: z.number().int().min(1).max(2147483647),
  sourceArtifactSha256: z.string().regex(/^[a-f0-9]{64}$/), importRunId: z.uuid(),
}).strict();
export const createManualSchema = z.object({ submissionId: z.uuid(), values: manualValuesSchema }).strict();
export const updateManualSchema = z.object({ id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646), values: manualValuesSchema }).strict();
export const historicalRecordSchema = z.object({
  origin: z.enum(["HISTORICAL_REGISTRY", "HISTORICAL_PAYROLL"]),
  values: historicalValuesSchema,
  // Preserve a supplied unsplit historical full name; do not guess name parts.
  originalFullName: z.string().trim().max(240).refine(value => !/[\u0000-\u001f\u007f]/.test(value)).default(""),
  provenance: provenanceSchema,
}).strict();
export const listSchema = z.object({
  page: z.number().int().min(1).max(10000).default(1), pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(10),
  search: z.string().trim().max(120).default(""), status: z.enum(TUPAD_STATUSES).optional(),
  sort: z.enum(["createdAt", "tupadId", "fullName", "status"]).default("createdAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
}).strict();
export type ManualValues = z.infer<typeof manualValuesSchema>;

export function participationValues(values: ManualValues, originalFullName?: string) {
  const optional = (name: string) => values[name] || null;
  return {
    tupadId: optional("tupadId"), firstName: optional("firstName"), middleName: optional("middleName"),
    lastName: optional("lastName"), extensionName: optional("extensionName"),
    fullName: originalFullName || [values.firstName, values.middleName, values.lastName, values.extensionName].filter(Boolean).join(" ") || null,
    sex: optional("sex"), birthdate: optional("birthdate"), contact: optional("contact"), street: optional("street"),
    barangay: optional("barangay"), municipality: optional("municipality"), province: optional("province"), batchPeriod: optional("batchPeriod"),
    daysWorked: values.daysWorked ? Number(values.daysWorked) : null,
    dailyWage: optional("dailyWage"), totalAmount: optional("totalAmount"),
  };
}

/** Only already-validated decimal strings. No wage multiplication, payment
 * verification requirement, or worksheet-name heuristic. Zero is unresolved.
 */
export function historicalClassification(total: string | null | undefined): "Pending" | "Released" | "REVIEW_REQUIRED" {
  if (total === "" || total === null || total === undefined) return "Pending";
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(total) || /^0(?:\.0{1,2})?$/.test(total)) return "REVIEW_REQUIRED";
  return "Released";
}

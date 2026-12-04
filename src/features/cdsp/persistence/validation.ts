import { z } from "zod";
import { CDSP_SCHEDULE_FORM_SCHEMA, cdspScheduleValues } from "../schedule-form-validation";

export const scheduleValuesSchema = CDSP_SCHEDULE_FORM_SCHEMA;
export const createApplicationSchema = z.strictObject({ submissionId: z.uuid(), values: scheduleValuesSchema });
export const updateApplicationSchema = z.strictObject({
  id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646), values: scheduleValuesSchema,
});
export const recordIdSchema = z.uuid();
export const recordActionSchema = z.strictObject({
  id: z.uuid(), expectedVersion: z.number().int().min(1).max(2147483646),
});
export const listSchema = z.strictObject({
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(50),
  search: z.string().trim().max(240).default(""),
}).strict();

export function applicationValues(values: z.infer<typeof scheduleValuesSchema>) {
  return cdspScheduleValues(values);
}

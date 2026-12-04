import { z } from "zod";
import type { RecordFormField, RecordFormValues } from "@/components/records/record-form-dialog";
import type { CdspScheduleRecord } from "./schedule";

export const CDSP_SCHEDULE_FIELDS: readonly RecordFormField[] = [
  { name: "activityDate", label: "Date", section: "Schedule information", type: "date", required: true, maxLength: 10 },
  { name: "school", label: "School", section: "Schedule information", required: true, maxLength: 240 },
  { name: "participants", label: "Participants", section: "Schedule information", required: false, maxLength: 120,
    description: "Leave blank when the source table does not specify participants." },
];

const text = (max: number, required: boolean) => z.string().trim().max(max)
  .refine(value => !/[\u0000-\u001f\u007f]/.test(value), "Remove control characters.")
  .refine(value => !required || value.length > 0, "This field is required.");

export const CDSP_SCHEDULE_FORM_SCHEMA = z.strictObject({
  activityDate: text(10, true).refine(value => !value.startsWith("0000-") && z.iso.date().safeParse(value).success, "Use a valid date (YYYY-MM-DD)."),
  school: text(240, true),
  participants: text(120, false),
});

export function cdspScheduleFormDefaults(record?: CdspScheduleRecord): RecordFormValues {
  return {
    activityDate: record?.activityDate ?? "",
    school: record?.school ?? "",
    participants: record?.participants ?? "",
  };
}

export function cdspScheduleValues(values: z.infer<typeof CDSP_SCHEDULE_FORM_SCHEMA>) {
  return {
    activityDate: values.activityDate,
    school: values.school,
    participants: values.participants || null,
  };
}

"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import type { CdspScheduleRecord } from "./schedule";
import { CDSP_SCHEDULE_FIELDS, CDSP_SCHEDULE_FORM_SCHEMA, cdspScheduleFormDefaults } from "./schedule-form-validation";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & {
  record?: CdspScheduleRecord;
};

export function CdspScheduleForm({ record, ...props }: Props) {
  return <RecordFormDialog {...props} mode={record ? "edit" : "create"} hideTrigger={!!record}
    title={record ? `Edit CDSP schedule · ${record.school}` : "Add CDSP schedule record"}
    description="Save the date, school, and participants shown in the CDSP schedule."
    triggerLabel="Add CDSP record" schema={CDSP_SCHEDULE_FORM_SCHEMA} fields={CDSP_SCHEDULE_FIELDS}
    defaultValues={cdspScheduleFormDefaults(record)} confirmDiscard />;
}

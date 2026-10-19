"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import { TUPAD_FORM_SCHEMA, TUPAD_MANUAL_FIELDS, tupadFormDefaults } from "./form-validation";
import type { TupadDemoRecord } from "./demo-records";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & {
  record?: TupadDemoRecord;
};

export function TupadRecordForm({ record, ...props }: Props) {
  const mode = record ? "edit" : "create";
  return <RecordFormDialog {...props} mode={mode} hideTrigger={mode === "edit"}
    title={record ? `Edit ${record.tupadId} · Demonstration` : "Create TUPAD applicant · Demonstration"}
    triggerLabel="Add TUPAD applicant (demo)"
    description="Use fictional information only. Changes exist only in this workspace and disappear on reload. Nothing is saved to Supabase or browser storage."
    schema={TUPAD_FORM_SCHEMA} fields={TUPAD_MANUAL_FIELDS} defaultValues={tupadFormDefaults(record)} confirmDiscard
    successMessage={false} feedback={{ scope: "demonstration", subject: "record" }}
    notice={<div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
      <p>TUPAD ID, first name, last name and status are provisionally required for this demo, not approved office rules. Other fields are optional.</p>
      <p className="mt-2">Separate participations may share a TUPAD ID. Demo validation: valid calendar dates, non-negative whole days (up to 6 digits), amounts with up to 12 integer digits and 2 decimal places. These limits remain provisional.</p>
      <p className="mt-2">Source file and sheet are system-managed historical metadata, visible in record details only. Manual edits cannot change them.</p>
      <p className="mt-2">Amounts and status are entered independently. Saving never calculates payroll or infers release. Leave unknown historical information blank.</p>
    </div>} />;
}

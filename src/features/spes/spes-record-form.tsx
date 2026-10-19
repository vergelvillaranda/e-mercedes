"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import type { SpesDemoRecord } from "./demo-records";
import { SPES_FORM_SCHEMA, SPES_VALIDATION_MATRIX, spesFormDefaults } from "./form-validation";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & { record?: SpesDemoRecord };

export function SpesRecordForm({ record, ...props }: Props) {
  return <RecordFormDialog {...props} mode={record ? "edit" : "create"} hideTrigger={!!record}
    title={record ? `Edit SPES · ${record.studentName} · Demonstration` : "Create SPES application · Demonstration"}
    triggerLabel="Add SPES application (demo)"
    description="Use fictional information only. Changes exist in this workspace temporarily and disappear on reload. Nothing is saved to Supabase or browser storage."
    schema={SPES_FORM_SCHEMA} fields={SPES_VALIDATION_MATRIX} defaultValues={spesFormDefaults(record)}
    confirmDiscard successMessage={false} feedback={{ scope: "demonstration", subject: "record" }}
    notice={<div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
      <p>Student Name and Application Status are provisionally required for this demo, not approved office policies. School, Assigned Employer and Allowance are optional.</p>
      <p className="mt-2">Applied is a provisional UI default. No eligibility or status-transition policy is inferred. Student names do not have to be unique.</p>
      <p className="mt-2">Text is limited to 240 characters. Allowance uses non-negative decimal text with up to 12 integer digits and 2 decimal places. These limits and the allowance currency require owner approval; no allowance calculation is performed.</p>
    </div>} />;
}

"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import type { TesdaDemoRecord } from "./demo-records";
import { TESDA_FORM_SCHEMA, TESDA_VALIDATION_MATRIX, tesdaFormDefaults } from "./form-validation";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & { record?: TesdaDemoRecord };

export function TesdaRecordForm({ record, ...props }: Props) {
  return <RecordFormDialog {...props} mode={record ? "edit" : "create"} hideTrigger={!!record}
    title={record ? `Edit TESDA · ${record.traineeName} · Demonstration` : "Create TESDA training record · Demonstration"}
    triggerLabel="Add TESDA training record (demo)"
    description="Use fictional information only. Changes exist in this workspace temporarily and disappear on reload. Nothing is saved to Supabase or browser storage."
    schema={TESDA_FORM_SCHEMA} fields={TESDA_VALIDATION_MATRIX} defaultValues={tesdaFormDefaults(record)}
    confirmDiscard successMessage={false} feedback={{ scope: "demonstration", subject: "record" }}
    notice={<div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
      <p>Trainee Name and Status are provisionally required for this demo, not approved office policies. Course, Training Provider and Schedule are optional.</p>
      <p className="mt-2">Enrolled is a provisional UI default. No eligibility or status-transition policy is inferred. Trainee names do not have to be unique.</p>
      <p className="mt-2">Name, Course, Training Provider and Schedule use single-line text up to 240 characters. Blank optional values remain missing. These are provisional technical limits, not government policies.</p>
      <p className="mt-2">Schedule is optional descriptive text, not a structured calendar or attendance requirement. No dates, duration or timezone are inferred. Completed never automatically becomes Certified, and no status issues a certificate or verifies eligibility.</p>
    </div>} />;
}

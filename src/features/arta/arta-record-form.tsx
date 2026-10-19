"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import type { ArtaDemoRecord } from "./demo-records";
import { ARTA_FORM_SCHEMA, ARTA_VALIDATION_MATRIX, artaFormDefaults } from "./form-validation";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & { record?: ArtaDemoRecord };

export function ArtaRecordForm({ record, ...props }: Props) {
  return <RecordFormDialog {...props} mode={record ? "edit" : "create"} hideTrigger={!!record}
    title={record ? `Edit ARTA · ${record.serviceTransaction} · Demonstration` : "Create ARTA record · Demonstration"}
    triggerLabel="Add ARTA record (demo)"
    description="Use fictional information only. Changes exist in this workspace temporarily and disappear on reload. Nothing is saved to Supabase or browser storage."
    schema={ARTA_FORM_SCHEMA} fields={ARTA_VALIDATION_MATRIX} defaultValues={artaFormDefaults(record)}
    confirmDiscard successMessage={false} feedback={{ scope: "demonstration", subject: "record" }}
    notice={<div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
      <p>Service / Transaction and Status are provisionally required for this demo, not approved office policies. Target Processing Days, Actual Days and Month are optional.</p>
      <p className="mt-2">Under Review is a provisional UI default. No status-transition authority is inferred. Service names do not have to be unique.</p>
      <p className="mt-2">Day values are non-negative whole numbers up to 2147483647, the PostgreSQL integer limit, not a statutory deadline. Month uses YYYY-MM, years 0001–9999, with no timezone conversion. Text is limited to 240 characters.</p>
      <p className="mt-2">Statuses are entered explicitly. Comparing Target Processing Days and Actual Days never calculates compliance. No working-day, holiday, suspension, exception, eligibility or statutory-deadline policy is assumed.</p>
    </div>} />;
}

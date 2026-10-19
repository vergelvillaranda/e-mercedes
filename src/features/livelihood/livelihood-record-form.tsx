"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import type { LivelihoodDemoRecord } from "./demo-records";
import { LIVELIHOOD_FORM_SCHEMA, LIVELIHOOD_VALIDATION_MATRIX, livelihoodFormDefaults } from "./form-validation";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & { record?: LivelihoodDemoRecord };

export function LivelihoodRecordForm({ record, ...props }: Props) {
  return <RecordFormDialog {...props} mode={record ? "edit" : "create"} hideTrigger={!!record}
    title={record ? `Edit Livelihood · ${record.applicantName} · Demonstration` : "Create Livelihood application · Demonstration"}
    triggerLabel="Add Livelihood application (demo)"
    description="Use fictional information only. Changes exist in this workspace temporarily and disappear on reload. Nothing is saved to Supabase or browser storage."
    schema={LIVELIHOOD_FORM_SCHEMA} fields={LIVELIHOOD_VALIDATION_MATRIX} defaultValues={livelihoodFormDefaults(record)}
    confirmDiscard successMessage={false} feedback={{ scope: "demonstration", subject: "record" }}
    notice={<div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
      <p>Applicant Name and Status are provisionally required for this demo, not approved office policies. Project Type, Date Filed and Assistance Amount are optional.</p>
      <p className="mt-2">Pending is a provisional UI default. No eligibility or status-transition policy is inferred. Applicant names do not have to be unique.</p>
      <p className="mt-2">Date Filed is an optional calendar date (YYYY-MM-DD, years 0001–9999). No filing deadline or future-date restriction is assumed. Amounts never automatically change status or disburse funds.</p>
      <p className="mt-2">Text is limited to 240 characters. Assistance Amount uses non-negative decimal text with up to 12 integer digits and 2 decimal places. These limits and the assistance currency require owner approval; no assistance calculation is performed.</p>
    </div>} />;
}

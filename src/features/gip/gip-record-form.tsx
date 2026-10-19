"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import type { GipDemoRecord } from "./demo-records";
import { GIP_FORM_SCHEMA, GIP_VALIDATION_MATRIX, gipFormDefaults } from "./form-validation";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & { record?: GipDemoRecord };

export function GipRecordForm({ record, ...props }: Props) {
  return <RecordFormDialog {...props} mode={record ? "edit" : "create"} hideTrigger={!!record}
    title={record ? `Edit GIP · ${record.internName} · Demonstration` : "Create GIP record · Demonstration"}
    triggerLabel="Add GIP record (demo)"
    description="Use fictional information only. Changes exist in this workspace temporarily and disappear on reload. Nothing is saved to Supabase or browser storage."
    schema={GIP_FORM_SCHEMA} fields={GIP_VALIDATION_MATRIX} defaultValues={gipFormDefaults(record)}
    confirmDiscard successMessage={false} feedback={{ scope: "demonstration", subject: "record" }}
    notice={<div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
      <p>Intern Name and Status are provisionally required for this demo, not approved office policies. Assigned Office, Start Date and Monthly Allowance are optional.</p>
      <p className="mt-2">Onboarding is a provisional UI default. No eligibility or status-transition policy is inferred. Intern names do not have to be unique.</p>
      <p className="mt-2">Start Date is an optional calendar date (YYYY-MM-DD, years 0001–9999). No filing deadline or future-date restriction is assumed. Neither dates nor allowances automatically change status or trigger payouts. No internship duration or stipend rate is inferred.</p>
      <p className="mt-2">Text is limited to 240 characters. Monthly Allowance uses non-negative decimal text with up to 12 integer digits and 2 decimal places. These limits and the allowance currency require owner approval; no allowance calculation is performed.</p>
    </div>} />;
}

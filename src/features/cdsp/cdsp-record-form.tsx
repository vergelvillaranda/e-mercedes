"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import type { CdspDemoRecord } from "./demo-records";
import { CDSP_FORM_SCHEMA, CDSP_VALIDATION_MATRIX, cdspFormDefaults } from "./form-validation";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & { record?: CdspDemoRecord };

export function CdspRecordForm({ record, ...props }: Props) {
  return <RecordFormDialog {...props} mode={record ? "edit" : "create"} hideTrigger={!!record}
    title={record ? `Edit CDSP · ${record.beneficiaryGroup} · Demonstration` : "Create CDSP record · Demonstration"}
    triggerLabel="Add CDSP record (demo)"
    description="Use fictional information only. Changes exist in this workspace temporarily and disappear on reload. Nothing is saved to Supabase or browser storage."
    schema={CDSP_FORM_SCHEMA} fields={CDSP_VALIDATION_MATRIX} defaultValues={cdspFormDefaults(record)}
    confirmDiscard successMessage={false} feedback={{ scope: "demonstration", subject: "record" }}
    notice={<div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
      <p>Beneficiary/Group and Status are provisionally required for this demo, not approved office policies. Activity, Date and Budget are optional.</p>
      <p className="mt-2">Proposed is a provisional UI default. No eligibility or status-transition policy is inferred. Beneficiary names do not have to be unique.</p>
      <p className="mt-2">Date is an optional calendar date (YYYY-MM-DD, years 0001–9999). No filing deadline or future-date restriction is assumed. Amounts never automatically change status or disburse funds.</p>
      <p className="mt-2">Text is limited to 240 characters. Budget uses non-negative decimal text with up to 12 integer digits and 2 decimal places. These limits and the budget currency require owner approval; no budget calculation is performed.</p>
    </div>} />;
}

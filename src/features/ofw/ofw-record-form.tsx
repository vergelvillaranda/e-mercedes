"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import type { OfwDemoRecord } from "./demo-records";
import { OFW_FORM_SCHEMA, OFW_VALIDATION_MATRIX, ofwFormDefaults } from "./form-validation";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & { record?: OfwDemoRecord };

export function OfwRecordForm({ record, ...props }: Props) {
  return <RecordFormDialog {...props} mode={record ? "edit" : "create"} hideTrigger={!!record}
    title={record ? `Edit OFW · ${record.applicantName} · Demonstration` : "Create OFW application · Demonstration"}
    triggerLabel="Add OFW application (demo)"
    description="Use fictional information only. Changes exist in this workspace temporarily and disappear on reload. Nothing is saved to Supabase or browser storage."
    schema={OFW_FORM_SCHEMA} fields={OFW_VALIDATION_MATRIX} defaultValues={ofwFormDefaults(record)}
    confirmDiscard successMessage={false} feedback={{ scope: "demonstration", subject: "record" }}
    notice={<div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
      <p>Applicant Name and Status are provisionally required for this demo, not approved office policies. Destination Country, Recruitment Agency and Contact are optional.</p>
      <p className="mt-2">Pre-departure is a provisional UI default. No eligibility or status-transition policy is inferred. Applicant names do not have to be unique.</p>
      <p className="mt-2">Names, countries and agencies use single-line text up to 240 characters; Contact uses up to 80. Blank optional values remain missing. These are provisional technical limits, not government policies.</p>
      <p className="mt-2">Contact is text, preserving leading zeros, + prefixes, extensions and email-like values. No phone-only format, approved country list, immigration or agency licensing verification is assumed.</p>
    </div>} />;
}

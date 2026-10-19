"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import type { JobReferralDemoRecord } from "./demo-records";
import { JOB_REFERRALS_FORM_SCHEMA, JOB_REFERRALS_VALIDATION_MATRIX, jobReferralFormDefaults } from "./form-validation";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & { record?: JobReferralDemoRecord };

export function JobReferralRecordForm({ record, ...props }: Props) {
  return <RecordFormDialog {...props} mode={record ? "edit" : "create"} hideTrigger={!!record}
    title={record ? `Edit job referral · ${record.applicantName} · Demonstration` : "Create job referral · Demonstration"}
    triggerLabel="Add job referral (demo)"
    description="Use fictional information only. Changes exist in this workspace temporarily and disappear on reload. Nothing is saved to Supabase or browser storage."
    schema={JOB_REFERRALS_FORM_SCHEMA} fields={JOB_REFERRALS_VALIDATION_MATRIX} defaultValues={jobReferralFormDefaults(record)}
    confirmDiscard successMessage={false} feedback={{ scope: "demonstration", subject: "record" }}
    notice={<div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
      <p>Applicant Name and Status are provisionally required for this demo, not approved office policies. Employer, Date Issued and Position are optional.</p>
      <p className="mt-2">Issued is a provisional UI default. No eligibility or status-transition authority is inferred. Names and positions need not be unique; no person matching or deduplication is performed.</p>
      <p className="mt-2">Date Issued is an optional calendar date (YYYY-MM-DD, years 0001–9999). No filing deadline or future-date restriction is assumed. Names, employers and positions use a provisional limit of 240 characters.</p>
      <p className="mt-2">Record UUIDs are generated internally and remain stable during corrections. Optional Job Seeker linking is an isolated persistence proposal, not a mandatory office rule. This demo does not select or load linked records. Neither hiring nor Job Seeker status changes are inferred.</p>
    </div>} />;
}

"use client";

import type { ComponentProps } from "react";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import type { JobSeekerDemoRecord } from "./demo-records";
import { JOB_SEEKERS_FORM_SCHEMA, JOB_SEEKERS_VALIDATION_MATRIX, jobSeekerFormDefaults } from "./form-validation";

type Props = Pick<ComponentProps<typeof RecordFormDialog>, "allowed" | "onSave" | "open" | "onOpenChange" | "finalFocus"> & { record?: JobSeekerDemoRecord };

export function JobSeekerRecordForm({ record, ...props }: Props) {
  return <RecordFormDialog {...props} mode={record ? "edit" : "create"} hideTrigger={!!record}
    title={record ? `Edit job seeker · ${record.fullName} · Demonstration` : "Create job seeker · Demonstration"}
    triggerLabel="Add job seeker (demo)"
    description="Use fictional information only. Changes exist in this workspace temporarily and disappear on reload. Nothing is saved to Supabase or browser storage."
    schema={JOB_SEEKERS_FORM_SCHEMA} fields={JOB_SEEKERS_VALIDATION_MATRIX} defaultValues={jobSeekerFormDefaults(record)}
    confirmDiscard successMessage={false} feedback={{ scope: "demonstration", subject: "record" }}
    notice={<div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
      <p>Full Name and Status are provisionally required for this demo, not approved office policies. Skill/Field, Date Registered and Contact are optional.</p>
      <p className="mt-2">Registered is a provisional UI default. No eligibility or status-transition authority is inferred. Names and contacts need not be unique; no person matching or deduplication is performed.</p>
      <p className="mt-2">Date Registered is an optional calendar date (YYYY-MM-DD, years 0001–9999). No filing deadline or future-date restriction is assumed. Contact is optional text up to 80 characters; names and skills use up to 240.</p>
      <p className="mt-2">Record UUIDs are generated internally and remain stable during corrections. No referral is created, no future referral linkage is required, and status never automatically changes to Placed.</p>
    </div>} />;
}

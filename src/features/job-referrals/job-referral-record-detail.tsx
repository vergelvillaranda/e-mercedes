"use client";

import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { findJobReferralDemoRecord, type JobReferralDemoRecord } from "./demo-records";
import { JobReferralStatusBadge } from "./job-referral-status-badge";

export function JobReferralRecordDetail({ recordId, records }: { recordId: unknown; records: readonly JobReferralDemoRecord[] }) {
  const record = findJobReferralDemoRecord(records, recordId);
  return <RecordDetailDialog
    triggerLabel={record ? `View job referral details for ${record.applicantName} · ${record.id}` : "View job referral record details"}
    trigger={record?.applicantName} title={record ? `Job-referral record · ${record.applicantName}` : "Job-referral record unavailable"}
    description="Read-only fictional demonstration. Referral dates are date-only values. Applicant names remain independent; no matching or hiring verification is inferred."
    status={record && <JobReferralStatusBadge status={record.status} />}
    unavailable={!record} sections={record ? [
      { title: "Job-referral information", fields: [{ label: "Applicant Name", value: record.applicantName }, { label: "Employer", value: record.employer }, { label: "Position", value: record.position }] },
      { title: "Referral information", fields: [{ label: "Record ID", value: record.id }, { label: "Date Issued", value: record.dateIssued }, { label: "Status", value: record.status }] },
    ] : []}
    notice={<aside aria-label="Fictional job-referral detail notice" className="mb-5 rounded-lg border border-primary/20 bg-accent p-3 text-sm text-accent-foreground">
      <p className="font-medium">Fictional demonstration data only</p>
      <p className="mt-1">These are fictional job referrals, not real government records. Missing values are “Not provided”. No live records or linked Job Seeker data are retrieved. Referrals never automatically change Job Seeker statuses.</p>
    </aside>} />;
}

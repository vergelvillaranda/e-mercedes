"use client";

import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { findJobSeekerDemoRecord, type JobSeekerDemoRecord } from "./demo-records";
import { JobSeekerStatusBadge } from "./job-seeker-status-badge";

export function JobSeekerRecordDetail({ recordId, records }: { recordId: unknown; records: readonly JobSeekerDemoRecord[] }) {
  const record = findJobSeekerDemoRecord(records, recordId);
  return <RecordDetailDialog
    triggerLabel={record ? `View job seeker details for ${record.fullName} · ${record.id}` : "View job seeker record details"}
    trigger={record?.fullName} title={record ? `Job-seeker record · ${record.fullName}` : "Job-seeker record unavailable"}
    description="Read-only fictional demonstration. Registration dates are date-only values. A record UUID does not identify a matched person or imply a referral."
    status={record && <JobSeekerStatusBadge status={record.status} />}
    unavailable={!record} sections={record ? [
      { title: "Job-seeker information", fields: [{ label: "Full Name", value: record.fullName }, { label: "Skill/Field", value: record.skillField }, { label: "Contact", value: record.contact }] },
      { title: "Registration information", fields: [{ label: "Record ID", value: record.id }, { label: "Date Registered", value: record.dateRegistered }, { label: "Status", value: record.status }] },
    ] : []}
    notice={<aside aria-label="Fictional job-seeker detail notice" className="mb-5 rounded-lg border border-primary/20 bg-accent p-3 text-sm text-accent-foreground">
      <p className="font-medium">Fictional demonstration data only</p>
      <p className="mt-1">These are fictional job seekers, not real government records. Missing values are “Not provided”. No live records are retrieved, contacts verified, people matched or referrals created.</p>
    </aside>} />;
}

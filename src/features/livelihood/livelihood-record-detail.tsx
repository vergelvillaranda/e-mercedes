"use client";

import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { findLivelihoodDemoRecord, type LivelihoodDemoRecord } from "./demo-records";
import { LivelihoodStatusBadge } from "./livelihood-status-badge";

export function LivelihoodRecordDetail({ recordId, records }: { recordId: unknown; records: readonly LivelihoodDemoRecord[] }) {
  const record = findLivelihoodDemoRecord(records, recordId);
  return <RecordDetailDialog
    triggerLabel={record ? `View Livelihood details for ${record.applicantName} · ${record.id}` : "View Livelihood record details"}
    trigger={record?.applicantName} title={record ? `Livelihood record · ${record.applicantName}` : "Livelihood record unavailable"}
    description="Read-only fictional demonstration. Assistance Amount is shown exactly as entered, without calculations."
    status={record && <LivelihoodStatusBadge status={record.status} />}
    unavailable={!record} sections={record ? [
      { title: "Applicant information", fields: [{ label: "Applicant Name", value: record.applicantName }, { label: "Project Type", value: record.projectType }] },
      { title: "Application information", fields: [{ label: "Date Filed", value: record.dateFiled }, { label: "Assistance Amount", value: record.assistanceAmount }, { label: "Status", value: record.status }] },
    ] : []}
    notice={<aside aria-label="Fictional Livelihood detail notice" className="mb-5 rounded-lg border border-primary/20 bg-accent p-3 text-sm text-accent-foreground">
      <p className="font-medium">Fictional demonstration data only</p>
      <p className="mt-1">These are fictional applicants and projects, not real applications or assistance payments. Missing values are “Not provided”, never an assumed zero. No live records are retrieved. Amounts never imply release or disbursement.</p>
    </aside>} />;
}

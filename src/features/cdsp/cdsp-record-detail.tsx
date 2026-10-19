"use client";

import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { findCdspDemoRecord, type CdspDemoRecord } from "./demo-records";
import { CdspStatusBadge } from "./cdsp-status-badge";

export function CdspRecordDetail({ recordId, records }: { recordId: unknown; records: readonly CdspDemoRecord[] }) {
  const record = findCdspDemoRecord(records, recordId);
  return <RecordDetailDialog
    triggerLabel={record ? `View CDSP details for ${record.beneficiaryGroup} · ${record.id}` : "View CDSP record details"}
    trigger={record?.beneficiaryGroup} title={record ? `CDSP record · ${record.beneficiaryGroup}` : "CDSP record unavailable"}
    description="Read-only fictional demonstration. Budget is shown exactly as entered, without calculations."
    status={record && <CdspStatusBadge status={record.status} />}
    unavailable={!record} sections={record ? [
      { title: "Beneficiary/group information", fields: [{ label: "Beneficiary/Group", value: record.beneficiaryGroup }, { label: "Activity", value: record.activity }] },
      { title: "Activity information", fields: [{ label: "Date", value: record.activityDate }, { label: "Budget", value: record.budget }, { label: "Status", value: record.status }] },
    ] : []}
    notice={<aside aria-label="Fictional CDSP detail notice" className="mb-5 rounded-lg border border-primary/20 bg-accent p-3 text-sm text-accent-foreground">
      <p className="font-medium">Fictional demonstration data only</p>
      <p className="mt-1">These are fictional beneficiaries and projects, not real applications or budget payments. Missing values are “Not provided”, never an assumed zero. No live records are retrieved. Amounts never imply release or disbursement.</p>
    </aside>} />;
}

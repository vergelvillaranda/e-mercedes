"use client";

import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { findSpesDemoRecord, type SpesDemoRecord } from "./demo-records";
import { SpesStatusBadge } from "./spes-status-badge";

export function SpesRecordDetail({ recordId, records }: { recordId: unknown; records: readonly SpesDemoRecord[] }) {
  const record = findSpesDemoRecord(records, recordId);
  return <RecordDetailDialog
    triggerLabel={record ? `View SPES details for ${record.studentName} · ${record.id}` : "View SPES record details"}
    trigger={record?.studentName} title={record ? `SPES record · ${record.studentName}` : "SPES record unavailable"}
    description="Read-only fictional demonstration. Allowance is shown exactly as entered, without calculations."
    status={record && <SpesStatusBadge status={record.applicationStatus} />}
    unavailable={!record} sections={record ? [
      { title: "Student information", fields: [{ label: "Student Name", value: record.studentName }, { label: "School", value: record.school }] },
      { title: "Application information", fields: [{ label: "Assigned Employer", value: record.assignedEmployer }, { label: "Allowance", value: record.allowance }, { label: "Application Status", value: record.applicationStatus }] },
    ] : []}
    notice={<aside aria-label="Fictional SPES detail notice" className="mb-5 rounded-lg border border-primary/20 bg-accent p-3 text-sm text-accent-foreground">
      <p className="font-medium">Fictional demonstration data only</p>
      <p className="mt-1">These are not real students, schools, employers or allowance payments. Missing values are “Not provided”, never an assumed zero. No live records are retrieved.</p>
    </aside>} />;
}

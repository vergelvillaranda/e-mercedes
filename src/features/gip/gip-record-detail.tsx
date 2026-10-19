"use client";

import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { findGipDemoRecord, type GipDemoRecord } from "./demo-records";
import { GipStatusBadge } from "./gip-status-badge";

export function GipRecordDetail({ recordId, records }: { recordId: unknown; records: readonly GipDemoRecord[] }) {
  const record = findGipDemoRecord(records, recordId);
  return <RecordDetailDialog
    triggerLabel={record ? `View GIP details for ${record.internName} · ${record.id}` : "View GIP record details"}
    trigger={record?.internName} title={record ? `GIP record · ${record.internName}` : "GIP record unavailable"}
    description="Read-only fictional demonstration. Monthly Allowance is shown exactly as entered, without calculations."
    status={record && <GipStatusBadge status={record.status} />}
    unavailable={!record} sections={record ? [
      { title: "Intern information", fields: [{ label: "Intern Name", value: record.internName }, { label: "Assigned Office", value: record.assignedOffice }] },
      { title: "Internship information", fields: [{ label: "Start Date", value: record.startDate }, { label: "Monthly Allowance", value: record.monthlyAllowance }, { label: "Status", value: record.status }] },
    ] : []}
    notice={<aside aria-label="Fictional GIP detail notice" className="mb-5 rounded-lg border border-primary/20 bg-accent p-3 text-sm text-accent-foreground">
      <p className="font-medium">Fictional demonstration data only</p>
      <p className="mt-1">These are fictional interns and office assignments, not real applications or allowance payments. Missing values are “Not provided”, never an assumed zero. No live records are retrieved. Amounts never imply release or disbursement.</p>
    </aside>} />;
}

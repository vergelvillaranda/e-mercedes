"use client";

import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { findTesdaDemoRecord, type TesdaDemoRecord } from "./demo-records";
import { TesdaStatusBadge } from "./tesda-status-badge";

export function TesdaRecordDetail({ recordId, records }: { recordId: unknown; records: readonly TesdaDemoRecord[] }) {
  const record = findTesdaDemoRecord(records, recordId);
  return <RecordDetailDialog
    triggerLabel={record ? `View TESDA details for ${record.traineeName} · ${record.id}` : "View TESDA record details"}
    trigger={record?.traineeName} title={record ? `TESDA record · ${record.traineeName}` : "TESDA record unavailable"}
    description="Read-only fictional demonstration. Schedule is descriptive text, not an attendance or training calendar. Status labels do not issue certificates."
    status={record && <TesdaStatusBadge status={record.status} />}
    unavailable={!record} sections={record ? [
      { title: "Trainee information", fields: [{ label: "Trainee Name", value: record.traineeName }] },
      { title: "Training information", fields: [{ label: "Course", value: record.course }, { label: "Training Provider", value: record.trainingProvider }, { label: "Schedule", value: record.schedule }, { label: "Status", value: record.status }] },
    ] : []}
    notice={<aside aria-label="Fictional TESDA detail notice" className="mb-5 rounded-lg border border-primary/20 bg-accent p-3 text-sm text-accent-foreground">
      <p className="font-medium">Fictional demonstration data only</p>
      <p className="mt-1">These are fictional trainees, courses, providers and schedules, not real TESDA records. Missing values are “Not provided”. No live records, attendance or external verification services are used.</p>
    </aside>} />;
}

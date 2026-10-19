"use client";

import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { findTupadDemoRecord, type TupadDemoRecord } from "./demo-records";
import { tupadDetailSections } from "./tupad-detail";
import { TupadStatusBadge } from "./tupad-status-badge";

export function TupadRecordDetail({ recordId, records }: {
  recordId: unknown; records: readonly TupadDemoRecord[];
}) {
  const record = findTupadDemoRecord(records, recordId);
  return <RecordDetailDialog
    triggerLabel={record ? `View details for ${record.tupadId}${records.filter(row=>row.tupadId===record.tupadId).length>1 ? ` · ${record.fullName} · ${record.id}` : ""}` : "View record details"}
    trigger={record?.fullName} title={record ? `TUPAD record · ${record.tupadId}` : "TUPAD record unavailable"}
    description="Read-only demonstration record. Dates use YYYY-MM-DD; monetary values are shown in PHP as supplied."
    status={record && <TupadStatusBadge status={record.status} />}
    unavailable={!record} sections={record ? tupadDetailSections(record) : []}
    notice={<aside aria-label="Fictional detail data notice" className="mb-5 rounded-lg border border-primary/20 bg-accent p-3 text-sm text-accent-foreground">
      <p className="font-medium">Fictional demonstration data only</p>
      <p className="mt-1">Names, dates, contact labels, amounts and source labels are invented examples—not real beneficiaries, payrolls or imported files. No calculations or release decisions are performed here.</p>
      <p className="mt-1">Missing information is shown as “Not provided”, never as zero. Source labels are displayed only; no file is opened or downloaded.</p>
    </aside>} />;
}

"use client";

import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { findArtaDemoRecord, type ArtaDemoRecord } from "./demo-records";
import { ArtaStatusBadge } from "./arta-status-badge";

export function ArtaRecordDetail({ recordId, records }: { recordId: unknown; records: readonly ArtaDemoRecord[] }) {
  const record = findArtaDemoRecord(records, recordId);
  return <RecordDetailDialog
    triggerLabel={record ? `View ARTA details for ${record.serviceTransaction} · ${record.id}` : "View ARTA record details"}
    trigger={record?.serviceTransaction} title={record ? `ARTA record · ${record.serviceTransaction}` : "ARTA record unavailable"}
    description="Read-only fictional demonstration. Day counts and Month are shown as entered. No compliance calculation is performed."
    status={record && <ArtaStatusBadge status={record.status} />}
    unavailable={!record} sections={record ? [
      { title: "Service information", fields: [{ label: "Service / Transaction", value: record.serviceTransaction }, { label: "Target Processing Days", value: record.targetProcessingDays }] },
      { title: "Processing information", fields: [{ label: "Actual Days", value: record.actualDays }, { label: "Month", value: record.reportingMonth }, { label: "Status", value: record.status }] },
    ] : []}
    notice={<aside aria-label="Fictional ARTA detail notice" className="mb-5 rounded-lg border border-primary/20 bg-accent p-3 text-sm text-accent-foreground">
      <p className="font-medium">Fictional demonstration data only</p>
      <p className="mt-1">These are fictional service transactions, not real office activity or a legal compliance determination. Missing values are “Not provided”, never an assumed zero. No live records are retrieved. Day counts never imply Compliant or Delayed.</p>
    </aside>} />;
}

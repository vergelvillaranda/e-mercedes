"use client";

import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { findOfwDemoRecord, type OfwDemoRecord } from "./demo-records";
import { OfwStatusBadge } from "./ofw-status-badge";

export function OfwRecordDetail({ recordId, records }: { recordId: unknown; records: readonly OfwDemoRecord[] }) {
  const record = findOfwDemoRecord(records, recordId);
  return <RecordDetailDialog
    triggerLabel={record ? `View OFW details for ${record.applicantName} · ${record.id}` : "View OFW record details"}
    trigger={record?.applicantName} title={record ? `OFW record · ${record.applicantName}` : "OFW record unavailable"}
    description="Read-only fictional demonstration. Contact, country and agency text are displayed as entered, without verification claims."
    status={record && <OfwStatusBadge status={record.status} />}
    unavailable={!record} sections={record ? [
      { title: "Applicant information", fields: [{ label: "Applicant Name", value: record.applicantName }, { label: "Destination Country", value: record.destinationCountry }] },
      { title: "Application information", fields: [{ label: "Recruitment Agency", value: record.recruitmentAgency }, { label: "Contact", value: record.contact }, { label: "Status", value: record.status }] },
    ] : []}
    notice={<aside aria-label="Fictional OFW detail notice" className="mb-5 rounded-lg border border-primary/20 bg-accent p-3 text-sm text-accent-foreground">
      <p className="font-medium">Fictional demonstration data only</p>
      <p className="mt-1">These are fictional applicants, destinations, agencies and contact references, not real OFW records. Missing values are “Not provided”. No live records are retrieved or licensing verified.</p>
    </aside>} />;
}

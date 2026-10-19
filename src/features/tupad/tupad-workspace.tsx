"use client";

import { PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { TUPAD_STATUSES, tupadSearchValues, type TupadDemoRecord } from "./demo-records";
import { TupadRecordDetail } from "./tupad-record-detail";
import { TupadStatusBadge } from "./tupad-status-badge";
import { PermissionAction } from "@/components/records/permission-action";
import type { TupadDemoCapabilities } from "./demo-capabilities";
import { createTupadDemoStore } from "./demo-store";
import { TupadRecordForm } from "./tupad-record-form";
import { recordDetailValue } from "@/lib/records/detail";

function detailColumns(records: readonly TupadDemoRecord[]): readonly RecordColumn<TupadDemoRecord>[] {
  return [
  { id: "tupadId", label: "TUPAD ID No.", value: (row) => row.tupadId },
  { id: "fullName", label: "Beneficiary", value: (row) => row.fullName,
    render: (row) => <TupadRecordDetail recordId={row.id} records={records} /> },
  { id: "location", label: "Location", value: (row) => `${row.barangay}, ${row.municipality}`,
    render: (row) => <><span className="block">{recordDetailValue(row.barangay)}</span><span className="type-helper">{recordDetailValue(row.municipality)}</span></> },
  { id: "batchPeriod", label: "Batch / Period", value: (row) => row.batchPeriod, render: row => recordDetailValue(row.batchPeriod) },
  { id: "status", label: "Status", value: (row) => row.status,
    render: (row) => <TupadStatusBadge status={row.status} /> },
  ];
}
const statusFilter: RecordFilter<TupadDemoRecord> = {
  label: "Status", options: TUPAD_STATUSES.map((status) => ({ label: status, value: status })), value: (row) => row.status,
};
const getRowId = (row: TupadDemoRecord) => row.id;

export function TupadWorkspace({ records: initialRecords, capabilities }: { records: readonly TupadDemoRecord[]; capabilities: TupadDemoCapabilities }) {
  const [store] = useState(() => createTupadDemoStore(initialRecords));
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [editing, setEditing] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const submissionId = useRef<string | null>(null);
  const columns = useMemo(() => [...detailColumns(records), ...(capabilities.update ? [{
    id: "actions", label: "Actions", value: () => "", sortable: false,
    render: (row: TupadDemoRecord) => <PermissionAction allowed={capabilities.update} variant="outline" size="sm"
      aria-label={`Edit ${row.tupadId}${records.filter(record=>record.tupadId===row.tupadId).length>1 ? ` · ${row.fullName} · ${row.id}` : ""}`} onClick={event => {
      editTrigger.current = event.currentTarget; setEditing(row.id); setEditOpen(true);
    }}>Edit {row.tupadId}</PermissionAction>,
  }] : [])], [records, capabilities.update]);
  const selected = records.find(record => record.id === editing);
  return <div ref={workspace}>
    <PageHeader title="TUPAD Applicants" description="Browse beneficiary records by location, batch and status." />
    <nav aria-label="TUPAD management views" className="mb-5 flex flex-wrap gap-4 text-sm text-primary underline underline-offset-4"><Link href="/programs/tupad/beneficiaries">Beneficiaries</Link><Link href="/programs/tupad/applicants">Applicants</Link></nav>
    <aside aria-label="Demonstration data notice" className="mb-6 rounded-lg border border-primary/20 bg-accent p-4">
      <p className="font-medium text-accent-foreground">Demonstration data only · Temporary workspace</p>
      <p className="mt-1 text-sm text-accent-foreground">These {records.length} fictional records are not real government records. Nothing here is loaded from or saved to the live database.</p>
      <p className="mt-2 text-sm text-accent-foreground">Authorized users may create and edit fictional records in memory only. Reloading or leaving this workspace discards saved demo changes. Deleting, imports, exports and payroll calculations are not enabled. Statuses are illustrative, not payment evidence.</p>
    </aside>
    <div className="mb-4">
      <TupadRecordForm allowed={capabilities.create} onSave={async values => {
        submissionId.current ??= crypto.randomUUID();
        const result = store.create(values, capabilities, submissionId.current);
        if (result.ok) { submissionId.current = null; setFeedback("Demo record created in this tab only. Reloading clears changes. Current filters may hide this record."); }
        return result;
      }} />
    </div>
    {selected && <TupadRecordForm key={selected.id} allowed={capabilities.update} record={selected} open={editOpen}
      onOpenChange={setEditOpen}
      finalFocus={() => editTrigger.current?.isConnected ? editTrigger.current : workspace.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? false}
      onSave={async values => {
        const result = store.update(selected.id, values, capabilities);
        if (result.ok) setFeedback("Demo record updated in this tab only. Reloading clears changes. Current filters may hide this record.");
        return result;
      }} />}
    {feedback && <p role="status" className="mb-4 text-sm text-primary">{feedback}</p>}
    <p className="type-helper mb-3">Select a beneficiary name to view details. Closing the dialog keeps your table search, filters, sort order and page.</p>
    <RecordsTable label="TUPAD demonstration records" records={records} columns={columns}
      getRowId={getRowId} searchValues={tupadSearchValues} filter={statusFilter}
      emptyTitle="No demonstration records" emptyDescription="No synthetic records are available in this preview." />
  </div>;
}

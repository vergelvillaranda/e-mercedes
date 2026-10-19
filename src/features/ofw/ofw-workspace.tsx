"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { PermissionAction } from "@/components/records/permission-action";
import { recordDetailValue } from "@/lib/records/detail";
import { OFW_STATUSES, ofwSearchValues, type OfwDemoRecord } from "./demo-records";
import type { OfwDemoCapabilities } from "./demo-capabilities";
import { createOfwDemoStore } from "./demo-store";
import { OfwRecordDetail } from "./ofw-record-detail";
import { OfwRecordForm } from "./ofw-record-form";
import { OfwStatusBadge } from "./ofw-status-badge";

const filter: RecordFilter<OfwDemoRecord> = {
  label: "Status", value: row => row.status,
  options: OFW_STATUSES.map(value => ({ value, label: value })),
};
const getRowId = (row: OfwDemoRecord) => row.id;

export function OfwWorkspace({ records: initialRecords, capabilities }: { records: readonly OfwDemoRecord[]; capabilities: OfwDemoCapabilities }) {
  const [store] = useState(() => createOfwDemoStore(initialRecords));
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [editing, setEditing] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const submissionId = useRef<string | null>(null);
  const columns = useMemo<readonly RecordColumn<OfwDemoRecord>[]>(() => [
    { id: "applicantName", label: "Applicant Name", value: row => row.applicantName,
      render: row => <OfwRecordDetail recordId={row.id} records={records} /> },
    { id: "destinationCountry", label: "Destination Country", value: row => row.destinationCountry ?? "", render: row => recordDetailValue(row.destinationCountry) },
    { id: "recruitmentAgency", label: "Recruitment Agency", value: row => row.recruitmentAgency ?? "", render: row => recordDetailValue(row.recruitmentAgency) },
    { id: "contact", label: "Contact", value: row => row.contact ?? "", render: row => recordDetailValue(row.contact) },
    { id: "status", label: "Status", value: row => row.status,
      render: row => <OfwStatusBadge status={row.status} /> },
    ...(capabilities.view && capabilities.update ? [{ id: "actions", label: "Actions", sortable: false, value: () => "",
      render: (row: OfwDemoRecord) => <PermissionAction allowed={capabilities.update} variant="outline" size="sm"
        aria-label={`Edit OFW ${row.applicantName} · ${row.id}`} onClick={event => {
          editTrigger.current = event.currentTarget; setEditing(row.id); setEditOpen(true);
        }}>Edit</PermissionAction>,
    }] : []),
  ], [records, capabilities.view, capabilities.update]);
  const selected = records.find(row => row.id === editing);

  // Defense-in-depth presentation only. The server must guard before supplying data.
  if (!capabilities.view) return <p role="alert">OFW access is unavailable.</p>;
  return <div ref={workspace}>
    <PageHeader title="OFW Assistance" description="Browse assistance applications, destination countries, recruitment agencies and application status." />
    <aside aria-label="OFW demonstration data notice" className="mb-6 rounded-lg border border-primary/20 bg-accent p-4">
      <p className="font-medium text-accent-foreground">Demonstration data only · Temporary workspace</p>
      <p className="mt-1 text-sm text-accent-foreground">These {records.length} fictional records are not real government records. No live Supabase records are loaded or saved.</p>
      <p className="mt-2 text-sm text-accent-foreground">Authorized demo edits exist in memory only. Reloading or leaving the workspace discards them. Deletion, imports, exports, document uploads and agency verification are not enabled.</p>
    </aside>
    <div className="mb-4"><OfwRecordForm allowed={capabilities.create} onSave={async values => {
      submissionId.current ??= crypto.randomUUID();
      const result = store.create(values, capabilities, submissionId.current);
      if (result.ok) { submissionId.current = null; setFeedback("OFW demo record created in this tab only. Reloading clears changes. Current filters may hide it."); }
      return result;
    }} /></div>
    {selected && <OfwRecordForm key={selected.id} allowed={capabilities.update} record={selected} open={editOpen} onOpenChange={setEditOpen}
      finalFocus={() => editTrigger.current?.isConnected ? editTrigger.current : workspace.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? false}
      onSave={async values => {
        const result = store.update(selected.id, values, capabilities);
        if (result.ok) setFeedback("OFW demo record updated in this tab only. Reloading clears changes. Current filters may hide it.");
        return result;
      }} />}
    {feedback && <p role="status" className="mb-4 text-sm text-primary">{feedback}</p>}
    <p className="type-helper mb-3">Select an applicant name for details. Closing a dialog preserves table search, filters, sorting and pagination. Contact values are displayed as entered, not verified.</p>
    <RecordsTable label="OFW demonstration records" records={records} columns={columns} getRowId={getRowId}
      searchValues={ofwSearchValues} filter={filter} emptyTitle="No OFW demonstration records"
      emptyDescription="No fictional applications are available in this preview." />
  </div>;
}

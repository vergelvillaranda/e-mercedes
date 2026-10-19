"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { PermissionAction } from "@/components/records/permission-action";
import { recordDetailValue } from "@/lib/records/detail";
import { SPES_STATUSES, spesAllowanceSortValue, spesSearchValues, type SpesDemoRecord } from "./demo-records";
import type { SpesDemoCapabilities } from "./demo-capabilities";
import { createSpesDemoStore } from "./demo-store";
import { SpesRecordDetail } from "./spes-record-detail";
import { SpesRecordForm } from "./spes-record-form";
import { SpesStatusBadge } from "./spes-status-badge";

const filter: RecordFilter<SpesDemoRecord> = {
  label: "Application Status", value: row => row.applicationStatus,
  options: SPES_STATUSES.map(value => ({ value, label: value })),
};
const getRowId = (row: SpesDemoRecord) => row.id;

export function SpesWorkspace({ records: initialRecords, capabilities }: { records: readonly SpesDemoRecord[]; capabilities: SpesDemoCapabilities }) {
  const [store] = useState(() => createSpesDemoStore(initialRecords));
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [editing, setEditing] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const submissionId = useRef<string | null>(null);
  const columns = useMemo<readonly RecordColumn<SpesDemoRecord>[]>(() => [
    { id: "studentName", label: "Student Name", value: row => row.studentName,
      render: row => <SpesRecordDetail recordId={row.id} records={records} /> },
    { id: "school", label: "School", value: row => row.school ?? "", render: row => recordDetailValue(row.school) },
    { id: "assignedEmployer", label: "Assigned Employer", value: row => row.assignedEmployer ?? "", render: row => recordDetailValue(row.assignedEmployer) },
    { id: "allowance", label: "Allowance", value: spesAllowanceSortValue, render: row => recordDetailValue(row.allowance) },
    { id: "applicationStatus", label: "Application Status", value: row => row.applicationStatus,
      render: row => <SpesStatusBadge status={row.applicationStatus} /> },
    ...(capabilities.view && capabilities.update ? [{ id: "actions", label: "Actions", sortable: false, value: () => "",
      render: (row: SpesDemoRecord) => <PermissionAction allowed={capabilities.update} variant="outline" size="sm"
        aria-label={`Edit SPES ${row.studentName} · ${row.id}`} onClick={event => {
          editTrigger.current = event.currentTarget; setEditing(row.id); setEditOpen(true);
        }}>Edit</PermissionAction>,
    }] : []),
  ], [records, capabilities.view, capabilities.update]);
  const selected = records.find(row => row.id === editing);

  // Defense-in-depth presentation only. The server must guard before supplying data.
  if (!capabilities.view) return <p role="alert">SPES access is unavailable.</p>;
  return <div ref={workspace}>
    <PageHeader title="SPES Applications" description="Browse student applications, schools, employers and application status." />
    <aside aria-label="SPES demonstration data notice" className="mb-6 rounded-lg border border-primary/20 bg-accent p-4">
      <p className="font-medium text-accent-foreground">Demonstration data only · Temporary workspace</p>
      <p className="mt-1 text-sm text-accent-foreground">These {records.length} fictional records are not real government records. No live Supabase records are loaded or saved.</p>
      <p className="mt-2 text-sm text-accent-foreground">Authorized demo edits exist in memory only. Reloading or leaving the workspace discards them. Deletion, imports, exports and allowance calculations are not enabled.</p>
    </aside>
    <div className="mb-4"><SpesRecordForm allowed={capabilities.create} onSave={async values => {
      submissionId.current ??= crypto.randomUUID();
      const result = store.create(values, capabilities, submissionId.current);
      if (result.ok) { submissionId.current = null; setFeedback("SPES demo record created in this tab only. Reloading clears changes. Current filters may hide it."); }
      return result;
    }} /></div>
    {selected && <SpesRecordForm key={selected.id} allowed={capabilities.update} record={selected} open={editOpen} onOpenChange={setEditOpen}
      finalFocus={() => editTrigger.current?.isConnected ? editTrigger.current : workspace.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? false}
      onSave={async values => {
        const result = store.update(selected.id, values, capabilities);
        if (result.ok) setFeedback("SPES demo record updated in this tab only. Reloading clears changes. Current filters may hide it.");
        return result;
      }} />}
    {feedback && <p role="status" className="mb-4 text-sm text-primary">{feedback}</p>}
    <p className="type-helper mb-3">Select a student name for details. Closing a dialog preserves table search, filters, sorting and pagination. Allowance values are displayed as entered.</p>
    <RecordsTable label="SPES demonstration records" records={records} columns={columns} getRowId={getRowId}
      searchValues={spesSearchValues} filter={filter} emptyTitle="No SPES demonstration records"
      emptyDescription="No fictional applications are available in this preview." />
  </div>;
}

"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { PermissionAction } from "@/components/records/permission-action";
import { recordDetailValue } from "@/lib/records/detail";
import { GIP_STATUSES, gipAmountSortValue, gipSearchValues, type GipDemoRecord } from "./demo-records";
import type { GipDemoCapabilities } from "./demo-capabilities";
import { createGipDemoStore } from "./demo-store";
import { GipRecordDetail } from "./gip-record-detail";
import { GipRecordForm } from "./gip-record-form";
import { GipStatusBadge } from "./gip-status-badge";

const filter: RecordFilter<GipDemoRecord> = {
  label: "Status", value: row => row.status,
  options: GIP_STATUSES.map(value => ({ value, label: value })),
};
const getRowId = (row: GipDemoRecord) => row.id;

export function GipWorkspace({ records: initialRecords, capabilities }: { records: readonly GipDemoRecord[]; capabilities: GipDemoCapabilities }) {
  const [store] = useState(() => createGipDemoStore(initialRecords));
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [editing, setEditing] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const submissionId = useRef<string | null>(null);
  const columns = useMemo<readonly RecordColumn<GipDemoRecord>[]>(() => [
    { id: "internName", label: "Intern Name", value: row => row.internName,
      render: row => <GipRecordDetail recordId={row.id} records={records} /> },
    { id: "assignedOffice", label: "Assigned Office", value: row => row.assignedOffice ?? "", render: row => recordDetailValue(row.assignedOffice) },
    { id: "startDate", label: "Start Date", value: row => row.startDate ?? "", render: row => recordDetailValue(row.startDate) },
    { id: "monthlyAllowance", label: "Monthly Allowance", value: gipAmountSortValue, render: row => recordDetailValue(row.monthlyAllowance) },
    { id: "status", label: "Status", value: row => row.status,
      render: row => <GipStatusBadge status={row.status} /> },
    ...(capabilities.view && capabilities.update ? [{ id: "actions", label: "Actions", sortable: false, value: () => "",
      render: (row: GipDemoRecord) => <PermissionAction allowed={capabilities.update} variant="outline" size="sm"
        aria-label={`Edit GIP ${row.internName} · ${row.id}`} onClick={event => {
          editTrigger.current = event.currentTarget; setEditing(row.id); setEditOpen(true);
        }}>Edit</PermissionAction>,
    }] : []),
  ], [records, capabilities.view, capabilities.update]);
  const selected = records.find(row => row.id === editing);

  // Defense-in-depth presentation only. The server must guard before supplying data.
  if (!capabilities.view) return <p role="alert">GIP access is unavailable.</p>;
  return <div ref={workspace}>
    <PageHeader title="GIP" description="Government Internship Program · intern records, assigned offices, monthly allowances and start dates." />
    <aside aria-label="GIP demonstration data notice" className="mb-6 rounded-lg border border-primary/20 bg-accent p-4">
      <p className="font-medium text-accent-foreground">Demonstration data only · Temporary workspace</p>
      <p className="mt-1 text-sm text-accent-foreground">These {records.length} fictional records are not real government records. No live Supabase records are loaded or saved.</p>
      <p className="mt-2 text-sm text-accent-foreground">Authorized demo edits exist in memory only. Reloading or leaving the workspace discards them. Deletion, imports, exports and allowance calculations are not enabled.</p>
    </aside>
    <div className="mb-4"><GipRecordForm allowed={capabilities.create} onSave={async values => {
      submissionId.current ??= crypto.randomUUID();
      const result = store.create(values, capabilities, submissionId.current);
      if (result.ok) { submissionId.current = null; setFeedback("GIP demo record created in this tab only. Reloading clears changes. Current filters may hide it."); }
      return result;
    }} /></div>
    {selected && <GipRecordForm key={selected.id} allowed={capabilities.update} record={selected} open={editOpen} onOpenChange={setEditOpen}
      finalFocus={() => editTrigger.current?.isConnected ? editTrigger.current : workspace.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? false}
      onSave={async values => {
        const result = store.update(selected.id, values, capabilities);
        if (result.ok) setFeedback("GIP demo record updated in this tab only. Reloading clears changes. Current filters may hide it.");
        return result;
      }} />}
    {feedback && <p role="status" className="mb-4 text-sm text-primary">{feedback}</p>}
    <p className="type-helper mb-3">Select an intern name for details. Closing a dialog preserves table search, filters, sorting and pagination. Monthly Allowance values are displayed as entered.</p>
    <RecordsTable label="GIP demonstration records" records={records} columns={columns} getRowId={getRowId}
      searchValues={gipSearchValues} filter={filter} emptyTitle="No GIP demonstration records"
      emptyDescription="No fictional applications are available in this preview." />
  </div>;
}

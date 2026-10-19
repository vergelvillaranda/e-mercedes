"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { PermissionAction } from "@/components/records/permission-action";
import { recordDetailValue } from "@/lib/records/detail";
import { LIVELIHOOD_STATUSES, livelihoodAmountSortValue, livelihoodSearchValues, type LivelihoodDemoRecord } from "./demo-records";
import type { LivelihoodDemoCapabilities } from "./demo-capabilities";
import { createLivelihoodDemoStore } from "./demo-store";
import { LivelihoodRecordDetail } from "./livelihood-record-detail";
import { LivelihoodRecordForm } from "./livelihood-record-form";
import { LivelihoodStatusBadge } from "./livelihood-status-badge";

const filter: RecordFilter<LivelihoodDemoRecord> = {
  label: "Status", value: row => row.status,
  options: LIVELIHOOD_STATUSES.map(value => ({ value, label: value })),
};
const getRowId = (row: LivelihoodDemoRecord) => row.id;

export function LivelihoodWorkspace({ records: initialRecords, capabilities }: { records: readonly LivelihoodDemoRecord[]; capabilities: LivelihoodDemoCapabilities }) {
  const [store] = useState(() => createLivelihoodDemoStore(initialRecords));
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [editing, setEditing] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const submissionId = useRef<string | null>(null);
  const columns = useMemo<readonly RecordColumn<LivelihoodDemoRecord>[]>(() => [
    { id: "applicantName", label: "Applicant Name", value: row => row.applicantName,
      render: row => <LivelihoodRecordDetail recordId={row.id} records={records} /> },
    { id: "projectType", label: "Project Type", value: row => row.projectType ?? "", render: row => recordDetailValue(row.projectType) },
    { id: "dateFiled", label: "Date Filed", value: row => row.dateFiled ?? "", render: row => recordDetailValue(row.dateFiled) },
    { id: "assistanceAmount", label: "Assistance Amount", value: livelihoodAmountSortValue, render: row => recordDetailValue(row.assistanceAmount) },
    { id: "status", label: "Status", value: row => row.status,
      render: row => <LivelihoodStatusBadge status={row.status} /> },
    ...(capabilities.view && capabilities.update ? [{ id: "actions", label: "Actions", sortable: false, value: () => "",
      render: (row: LivelihoodDemoRecord) => <PermissionAction allowed={capabilities.update} variant="outline" size="sm"
        aria-label={`Edit Livelihood ${row.applicantName} · ${row.id}`} onClick={event => {
          editTrigger.current = event.currentTarget; setEditing(row.id); setEditOpen(true);
        }}>Edit</PermissionAction>,
    }] : []),
  ], [records, capabilities.view, capabilities.update]);
  const selected = records.find(row => row.id === editing);

  // Defense-in-depth presentation only. The server must guard before supplying data.
  if (!capabilities.view) return <p role="alert">Livelihood access is unavailable.</p>;
  return <div ref={workspace}>
    <PageHeader title="Livelihood Applications" description="Browse livelihood applications, project types, assistance amounts and filing dates." />
    <aside aria-label="Livelihood demonstration data notice" className="mb-6 rounded-lg border border-primary/20 bg-accent p-4">
      <p className="font-medium text-accent-foreground">Demonstration data only · Temporary workspace</p>
      <p className="mt-1 text-sm text-accent-foreground">These {records.length} fictional records are not real government records. No live Supabase records are loaded or saved.</p>
      <p className="mt-2 text-sm text-accent-foreground">Authorized demo edits exist in memory only. Reloading or leaving the workspace discards them. Deletion, imports, exports and assistance calculations are not enabled.</p>
    </aside>
    <div className="mb-4"><LivelihoodRecordForm allowed={capabilities.create} onSave={async values => {
      submissionId.current ??= crypto.randomUUID();
      const result = store.create(values, capabilities, submissionId.current);
      if (result.ok) { submissionId.current = null; setFeedback("Livelihood demo record created in this tab only. Reloading clears changes. Current filters may hide it."); }
      return result;
    }} /></div>
    {selected && <LivelihoodRecordForm key={selected.id} allowed={capabilities.update} record={selected} open={editOpen} onOpenChange={setEditOpen}
      finalFocus={() => editTrigger.current?.isConnected ? editTrigger.current : workspace.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? false}
      onSave={async values => {
        const result = store.update(selected.id, values, capabilities);
        if (result.ok) setFeedback("Livelihood demo record updated in this tab only. Reloading clears changes. Current filters may hide it.");
        return result;
      }} />}
    {feedback && <p role="status" className="mb-4 text-sm text-primary">{feedback}</p>}
    <p className="type-helper mb-3">Select a applicant name for details. Closing a dialog preserves table search, filters, sorting and pagination. Assistance Amount values are displayed as entered.</p>
    <RecordsTable label="Livelihood demonstration records" records={records} columns={columns} getRowId={getRowId}
      searchValues={livelihoodSearchValues} filter={filter} emptyTitle="No Livelihood demonstration records"
      emptyDescription="No fictional applications are available in this preview." />
  </div>;
}

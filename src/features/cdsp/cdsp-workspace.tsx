"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { PermissionAction } from "@/components/records/permission-action";
import { recordDetailValue } from "@/lib/records/detail";
import { CDSP_STATUSES, cdspAmountSortValue, cdspSearchValues, type CdspDemoRecord } from "./demo-records";
import type { CdspDemoCapabilities } from "./demo-capabilities";
import { createCdspDemoStore } from "./demo-store";
import { CdspRecordDetail } from "./cdsp-record-detail";
import { CdspRecordForm } from "./cdsp-record-form";
import { CdspStatusBadge } from "./cdsp-status-badge";

const filter: RecordFilter<CdspDemoRecord> = {
  label: "Status", value: row => row.status,
  options: CDSP_STATUSES.map(value => ({ value, label: value })),
};
const getRowId = (row: CdspDemoRecord) => row.id;

export function CdspWorkspace({ records: initialRecords, capabilities }: { records: readonly CdspDemoRecord[]; capabilities: CdspDemoCapabilities }) {
  const [store] = useState(() => createCdspDemoStore(initialRecords));
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [editing, setEditing] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const submissionId = useRef<string | null>(null);
  const columns = useMemo<readonly RecordColumn<CdspDemoRecord>[]>(() => [
    { id: "beneficiaryGroup", label: "Beneficiary/Group", value: row => row.beneficiaryGroup,
      render: row => <CdspRecordDetail recordId={row.id} records={records} /> },
    { id: "activity", label: "Activity", value: row => row.activity ?? "", render: row => recordDetailValue(row.activity) },
    { id: "activityDate", label: "Date", value: row => row.activityDate ?? "", render: row => recordDetailValue(row.activityDate) },
    { id: "budget", label: "Budget", value: cdspAmountSortValue, render: row => recordDetailValue(row.budget) },
    { id: "status", label: "Status", value: row => row.status,
      render: row => <CdspStatusBadge status={row.status} /> },
    ...(capabilities.view && capabilities.update ? [{ id: "actions", label: "Actions", sortable: false, value: () => "",
      render: (row: CdspDemoRecord) => <PermissionAction allowed={capabilities.update} variant="outline" size="sm"
        aria-label={`Edit CDSP ${row.beneficiaryGroup} · ${row.id}`} onClick={event => {
          editTrigger.current = event.currentTarget; setEditing(row.id); setEditOpen(true);
        }}>Edit</PermissionAction>,
    }] : []),
  ], [records, capabilities.view, capabilities.update]);
  const selected = records.find(row => row.id === editing);

  // Defense-in-depth presentation only. The server must guard before supplying data.
  if (!capabilities.view) return <p role="alert">Cdsp access is unavailable.</p>;
  return <div ref={workspace}>
    <PageHeader title="CDSP" description="Browse cdsp applications, activitys, budget amounts and filing dates." />
    <aside aria-label="CDSP demonstration data notice" className="mb-6 rounded-lg border border-primary/20 bg-accent p-4">
      <p className="font-medium text-accent-foreground">Demonstration data only · Temporary workspace</p>
      <p className="mt-1 text-sm text-accent-foreground">These {records.length} fictional records are not real government records. No live Supabase records are loaded or saved.</p>
      <p className="mt-2 text-sm text-accent-foreground">Authorized demo edits exist in memory only. Reloading or leaving the workspace discards them. Deletion, imports, exports and budget calculations are not enabled.</p>
    </aside>
    <div className="mb-4"><CdspRecordForm allowed={capabilities.create} onSave={async values => {
      submissionId.current ??= crypto.randomUUID();
      const result = store.create(values, capabilities, submissionId.current);
      if (result.ok) { submissionId.current = null; setFeedback("CDSP demo record created in this tab only. Reloading clears changes. Current filters may hide it."); }
      return result;
    }} /></div>
    {selected && <CdspRecordForm key={selected.id} allowed={capabilities.update} record={selected} open={editOpen} onOpenChange={setEditOpen}
      finalFocus={() => editTrigger.current?.isConnected ? editTrigger.current : workspace.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? false}
      onSave={async values => {
        const result = store.update(selected.id, values, capabilities);
        if (result.ok) setFeedback("CDSP demo record updated in this tab only. Reloading clears changes. Current filters may hide it.");
        return result;
      }} />}
    {feedback && <p role="status" className="mb-4 text-sm text-primary">{feedback}</p>}
    <p className="type-helper mb-3">Select a beneficiary/group for details. Closing a dialog preserves table search, filters, sorting and pagination. Budget values are displayed as entered.</p>
    <RecordsTable label="CDSP demonstration records" records={records} columns={columns} getRowId={getRowId}
      searchValues={cdspSearchValues} filter={filter} emptyTitle="No CDSP demonstration records"
      emptyDescription="No fictional applications are available in this preview." />
  </div>;
}

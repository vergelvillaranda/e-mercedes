"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { PermissionAction } from "@/components/records/permission-action";
import { recordDetailValue } from "@/lib/records/detail";
import { ARTA_STATUSES, artaDaysSortValue, artaSearchValues, type ArtaDemoRecord } from "./demo-records";
import type { ArtaDemoCapabilities } from "./demo-capabilities";
import { createArtaDemoStore } from "./demo-store";
import { ArtaRecordDetail } from "./arta-record-detail";
import { ArtaRecordForm } from "./arta-record-form";
import { ArtaStatusBadge } from "./arta-status-badge";

const filter: RecordFilter<ArtaDemoRecord> = {
  label: "Status", value: row => row.status,
  options: ARTA_STATUSES.map(value => ({ value, label: value })),
};
const getRowId = (row: ArtaDemoRecord) => row.id;

export function ArtaWorkspace({ records: initialRecords, capabilities }: { records: readonly ArtaDemoRecord[]; capabilities: ArtaDemoCapabilities }) {
  const [store] = useState(() => createArtaDemoStore(initialRecords));
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [editing, setEditing] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const submissionId = useRef<string | null>(null);
  const columns = useMemo<readonly RecordColumn<ArtaDemoRecord>[]>(() => [
    { id: "serviceTransaction", label: "Service / Transaction", value: row => row.serviceTransaction,
      render: row => <ArtaRecordDetail recordId={row.id} records={records} /> },
    { id: "targetProcessingDays", label: "Target Processing Days", value: row => artaDaysSortValue(row.targetProcessingDays), render: row => recordDetailValue(row.targetProcessingDays) },
    { id: "actualDays", label: "Actual Days", value: row => artaDaysSortValue(row.actualDays), render: row => recordDetailValue(row.actualDays) },
    { id: "reportingMonth", label: "Month", value: row => row.reportingMonth ?? "", render: row => recordDetailValue(row.reportingMonth) },
    { id: "status", label: "Status", value: row => row.status,
      render: row => <ArtaStatusBadge status={row.status} /> },
    ...(capabilities.view && capabilities.update ? [{ id: "actions", label: "Actions", sortable: false, value: () => "",
      render: (row: ArtaDemoRecord) => <PermissionAction allowed={capabilities.update} variant="outline" size="sm"
        aria-label={`Edit ARTA ${row.serviceTransaction} · ${row.id}`} onClick={event => {
          editTrigger.current = event.currentTarget; setEditing(row.id); setEditOpen(true);
        }}>Edit</PermissionAction>,
    }] : []),
  ], [records, capabilities.view, capabilities.update]);
  const selected = records.find(row => row.id === editing);

  // Defense-in-depth presentation only. The server must guard before supplying data.
  if (!capabilities.view) return <p role="alert">ARTA access is unavailable.</p>;
  return <div ref={workspace}>
    <PageHeader title="ARTA" description="Anti-Red Tape Act compliance · service transactions, processing days and reporting months." />
    <aside aria-label="ARTA demonstration data notice" className="mb-6 rounded-lg border border-primary/20 bg-accent p-4">
      <p className="font-medium text-accent-foreground">Demonstration data only · Temporary workspace</p>
      <p className="mt-1 text-sm text-accent-foreground">These {records.length} fictional records are not real government records. No live Supabase records are loaded or saved.</p>
      <p className="mt-2 text-sm text-accent-foreground">Authorized demo edits exist in memory only. Reloading or leaving the workspace discards them. Deletion, imports, exports and automated compliance calculations are not enabled.</p>
    </aside>
    <div className="mb-4"><ArtaRecordForm allowed={capabilities.create} onSave={async values => {
      submissionId.current ??= crypto.randomUUID();
      const result = store.create(values, capabilities, submissionId.current);
      if (result.ok) { submissionId.current = null; setFeedback("ARTA demo record created in this tab only. Reloading clears changes. Current filters may hide it."); }
      return result;
    }} /></div>
    {selected && <ArtaRecordForm key={selected.id} allowed={capabilities.update} record={selected} open={editOpen} onOpenChange={setEditOpen}
      finalFocus={() => editTrigger.current?.isConnected ? editTrigger.current : workspace.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? false}
      onSave={async values => {
        const result = store.update(selected.id, values, capabilities);
        if (result.ok) setFeedback("ARTA demo record updated in this tab only. Reloading clears changes. Current filters may hide it.");
        return result;
      }} />}
    {feedback && <p role="status" className="mb-4 text-sm text-primary">{feedback}</p>}
    <p className="type-helper mb-3">Select a service or transaction for details. Closing a dialog preserves table search, filters, sorting and pagination. Day counts and Month values are displayed as entered. Statuses are explicit, never calculated.</p>
    <RecordsTable label="ARTA demonstration records" records={records} columns={columns} getRowId={getRowId}
      searchValues={artaSearchValues} filter={filter} emptyTitle="No ARTA demonstration records"
      emptyDescription="No fictional applications are available in this preview." />
  </div>;
}

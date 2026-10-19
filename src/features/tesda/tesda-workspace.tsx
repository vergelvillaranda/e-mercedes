"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { PermissionAction } from "@/components/records/permission-action";
import { recordDetailValue } from "@/lib/records/detail";
import { TESDA_STATUSES, tesdaSearchValues, type TesdaDemoRecord } from "./demo-records";
import type { TesdaDemoCapabilities } from "./demo-capabilities";
import { createTesdaDemoStore } from "./demo-store";
import { TesdaRecordDetail } from "./tesda-record-detail";
import { TesdaRecordForm } from "./tesda-record-form";
import { TesdaStatusBadge } from "./tesda-status-badge";

const filter: RecordFilter<TesdaDemoRecord> = {
  label: "Status", value: row => row.status,
  options: TESDA_STATUSES.map(value => ({ value, label: value })),
};
const getRowId = (row: TesdaDemoRecord) => row.id;

export function TesdaWorkspace({ records: initialRecords, capabilities }: { records: readonly TesdaDemoRecord[]; capabilities: TesdaDemoCapabilities }) {
  const [store] = useState(() => createTesdaDemoStore(initialRecords));
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [editing, setEditing] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const submissionId = useRef<string | null>(null);
  const columns = useMemo<readonly RecordColumn<TesdaDemoRecord>[]>(() => [
    { id: "traineeName", label: "Trainee Name", value: row => row.traineeName,
      render: row => <TesdaRecordDetail recordId={row.id} records={records} /> },
    { id: "course", label: "Course", value: row => row.course ?? "", render: row => recordDetailValue(row.course) },
    { id: "trainingProvider", label: "Training Provider", value: row => row.trainingProvider ?? "", render: row => recordDetailValue(row.trainingProvider) },
    { id: "schedule", label: "Schedule", value: row => row.schedule ?? "", render: row => recordDetailValue(row.schedule) },
    { id: "status", label: "Status", value: row => row.status,
      render: row => <TesdaStatusBadge status={row.status} /> },
    ...(capabilities.view && capabilities.update ? [{ id: "actions", label: "Actions", sortable: false, value: () => "",
      render: (row: TesdaDemoRecord) => <PermissionAction allowed={capabilities.update} variant="outline" size="sm"
        aria-label={`Edit TESDA ${row.traineeName} · ${row.id}`} onClick={event => {
          editTrigger.current = event.currentTarget; setEditing(row.id); setEditOpen(true);
        }}>Edit</PermissionAction>,
    }] : []),
  ], [records, capabilities.view, capabilities.update]);
  const selected = records.find(row => row.id === editing);

  // Defense-in-depth presentation only. The server must guard before supplying data.
  if (!capabilities.view) return <p role="alert">TESDA access is unavailable.</p>;
  return <div ref={workspace}>
    <PageHeader title="TESDA Training" description="Browse trainees, courses, training providers, descriptive schedules and training status." />
    <aside aria-label="TESDA demonstration data notice" className="mb-6 rounded-lg border border-primary/20 bg-accent p-4">
      <p className="font-medium text-accent-foreground">Demonstration data only · Temporary workspace</p>
      <p className="mt-1 text-sm text-accent-foreground">These {records.length} fictional records are not real government records. No live Supabase records are loaded or saved.</p>
      <p className="mt-2 text-sm text-accent-foreground">Authorized demo edits exist in memory only. Reloading or leaving the workspace discards them. Deletion, imports, exports, attendance calculations and certification issuance are not enabled.</p>
    </aside>
    <div className="mb-4"><TesdaRecordForm allowed={capabilities.create} onSave={async values => {
      submissionId.current ??= crypto.randomUUID();
      const result = store.create(values, capabilities, submissionId.current);
      if (result.ok) { submissionId.current = null; setFeedback("TESDA demo record created in this tab only. Reloading clears changes. Current filters may hide it."); }
      return result;
    }} /></div>
    {selected && <TesdaRecordForm key={selected.id} allowed={capabilities.update} record={selected} open={editOpen} onOpenChange={setEditOpen}
      finalFocus={() => editTrigger.current?.isConnected ? editTrigger.current : workspace.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? false}
      onSave={async values => {
        const result = store.update(selected.id, values, capabilities);
        if (result.ok) setFeedback("TESDA demo record updated in this tab only. Reloading clears changes. Current filters may hide it.");
        return result;
      }} />}
    {feedback && <p role="status" className="mb-4 text-sm text-primary">{feedback}</p>}
    <p className="type-helper mb-3">Select a trainee name for details. Closing a dialog preserves table search, filters, sorting and pagination. Schedules are descriptive text only; Completed never automatically becomes Certified or issues a certificate.</p>
    <RecordsTable label="TESDA demonstration records" records={records} columns={columns} getRowId={getRowId}
      searchValues={tesdaSearchValues} filter={filter} emptyTitle="No TESDA demonstration records"
      emptyDescription="No fictional training records are available in this preview." />
  </div>;
}

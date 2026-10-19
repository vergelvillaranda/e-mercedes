"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { PermissionAction } from "@/components/records/permission-action";
import { recordDetailValue } from "@/lib/records/detail";
import { JOB_SEEKERS_STATUSES, jobSeekerSearchValues, type JobSeekerDemoRecord } from "./demo-records";
import type { JobSeekerDemoCapabilities } from "./demo-capabilities";
import { createJobSeekerDemoStore } from "./demo-store";
import { JobSeekerRecordDetail } from "./job-seeker-record-detail";
import { JobSeekerRecordForm } from "./job-seeker-record-form";
import { JobSeekerStatusBadge } from "./job-seeker-status-badge";

const filter: RecordFilter<JobSeekerDemoRecord> = {
  label: "Status", value: row => row.status,
  options: JOB_SEEKERS_STATUSES.map(value => ({ value, label: value })),
};
const getRowId = (row: JobSeekerDemoRecord) => row.id;

export function JobSeekerWorkspace({ records: initialRecords, capabilities }: { records: readonly JobSeekerDemoRecord[]; capabilities: JobSeekerDemoCapabilities }) {
  const [store] = useState(() => createJobSeekerDemoStore(initialRecords));
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [editing, setEditing] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const submissionId = useRef<string | null>(null);
  const columns = useMemo<readonly RecordColumn<JobSeekerDemoRecord>[]>(() => [
    { id: "fullName", label: "Full Name", value: row => row.fullName,
      render: row => <JobSeekerRecordDetail recordId={row.id} records={records} /> },
    { id: "skillField", label: "Skill/Field", value: row => row.skillField ?? "", render: row => recordDetailValue(row.skillField) },
    { id: "dateRegistered", label: "Date Registered", value: row => row.dateRegistered ?? "", render: row => recordDetailValue(row.dateRegistered) },
    { id: "contact", label: "Contact", value: row => row.contact ?? "", render: row => recordDetailValue(row.contact) },
    { id: "status", label: "Status", value: row => row.status,
      render: row => <JobSeekerStatusBadge status={row.status} /> },
    ...(capabilities.view && capabilities.update ? [{ id: "actions", label: "Actions", sortable: false, value: () => "",
      render: (row: JobSeekerDemoRecord) => <PermissionAction allowed={capabilities.update} variant="outline" size="sm"
        aria-label={`Edit job seeker ${row.fullName} · ${row.id}`} onClick={event => {
          editTrigger.current = event.currentTarget; setEditing(row.id); setEditOpen(true);
        }}>Edit</PermissionAction>,
    }] : []),
  ], [records, capabilities.view, capabilities.update]);
  const selected = records.find(row => row.id === editing);

  // Defense-in-depth presentation only. The server must guard before supplying data.
  if (!capabilities.view) return <p role="alert">Job-seeker access is unavailable.</p>;
  return <div ref={workspace}>
    <PageHeader title="Job Seekers" description="Browse registered job seekers, skills, contact information and registration dates." />
    <aside aria-label="Job Seekers demonstration data notice" className="mb-6 rounded-lg border border-primary/20 bg-accent p-4">
      <p className="font-medium text-accent-foreground">Demonstration data only · Temporary workspace</p>
      <p className="mt-1 text-sm text-accent-foreground">These {records.length} fictional records are not real government records. No live Supabase records are loaded or saved.</p>
      <p className="mt-2 text-sm text-accent-foreground">Authorized demo edits exist in memory only. Reloading or leaving the workspace discards them. Deletion, imports, exports, person matching and referral creation are not enabled.</p>
    </aside>
    <div className="mb-4"><JobSeekerRecordForm allowed={capabilities.create} onSave={async values => {
      submissionId.current ??= crypto.randomUUID();
      const result = store.create(values, capabilities, submissionId.current);
      if (result.ok) { submissionId.current = null; setFeedback("Job-seeker demo record created in this tab only. Reloading clears changes. Current filters may hide it."); }
      return result;
    }} /></div>
    {selected && <JobSeekerRecordForm key={selected.id} allowed={capabilities.update} record={selected} open={editOpen} onOpenChange={setEditOpen}
      finalFocus={() => editTrigger.current?.isConnected ? editTrigger.current : workspace.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? false}
      onSave={async values => {
        const result = store.update(selected.id, values, capabilities);
        if (result.ok) setFeedback("Job-seeker demo record updated in this tab only. Reloading clears changes. Current filters may hide it.");
        return result;
      }} />}
    {feedback && <p role="status" className="mb-4 text-sm text-primary">{feedback}</p>}
    <p className="type-helper mb-3">Select a name for details. Closing a dialog preserves table state. UUIDs identify records, not matched persons. No referral or placement is inferred.</p>
    <RecordsTable label="Job Seekers demonstration records" records={records} columns={columns} getRowId={getRowId}
      searchValues={jobSeekerSearchValues} filter={filter} emptyTitle="No Job Seekers demonstration records"
      emptyDescription="No fictional job-seeker records are available in this preview." />
  </div>;
}

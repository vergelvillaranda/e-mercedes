"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { PermissionAction } from "@/components/records/permission-action";
import { recordDetailValue } from "@/lib/records/detail";
import { JOB_REFERRALS_STATUSES, jobReferralSearchValues, type JobReferralDemoRecord } from "./demo-records";
import type { JobReferralDemoCapabilities } from "./demo-capabilities";
import { createJobReferralDemoStore } from "./demo-store";
import { JobReferralRecordDetail } from "./job-referral-record-detail";
import { JobReferralRecordForm } from "./job-referral-record-form";
import { JobReferralStatusBadge } from "./job-referral-status-badge";

const filter: RecordFilter<JobReferralDemoRecord> = {
  label: "Status", value: row => row.status,
  options: JOB_REFERRALS_STATUSES.map(value => ({ value, label: value })),
};
const getRowId = (row: JobReferralDemoRecord) => row.id;

export function JobReferralWorkspace({ records: initialRecords, capabilities }: { records: readonly JobReferralDemoRecord[]; capabilities: JobReferralDemoCapabilities }) {
  const [store] = useState(() => createJobReferralDemoStore(initialRecords));
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [editing, setEditing] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const submissionId = useRef<string | null>(null);
  const columns = useMemo<readonly RecordColumn<JobReferralDemoRecord>[]>(() => [
    { id: "applicantName", label: "Applicant Name", value: row => row.applicantName,
      render: row => <JobReferralRecordDetail recordId={row.id} records={records} /> },
    { id: "employer", label: "Employer", value: row => row.employer ?? "", render: row => recordDetailValue(row.employer) },
    { id: "dateIssued", label: "Date Issued", value: row => row.dateIssued ?? "", render: row => recordDetailValue(row.dateIssued) },
    { id: "position", label: "Position", value: row => row.position ?? "", render: row => recordDetailValue(row.position) },
    { id: "status", label: "Status", value: row => row.status,
      render: row => <JobReferralStatusBadge status={row.status} /> },
    ...(capabilities.view && capabilities.update ? [{ id: "actions", label: "Actions", sortable: false, value: () => "",
      render: (row: JobReferralDemoRecord) => <PermissionAction allowed={capabilities.update} variant="outline" size="sm"
        aria-label={`Edit job referral ${row.applicantName} · ${row.id}`} onClick={event => {
          editTrigger.current = event.currentTarget; setEditing(row.id); setEditOpen(true);
        }}>Edit</PermissionAction>,
    }] : []),
  ], [records, capabilities.view, capabilities.update]);
  const selected = records.find(row => row.id === editing);

  // Defense-in-depth presentation only. The server must guard before supplying data.
  if (!capabilities.view) return <p role="alert">Job-referral access is unavailable.</p>;
  return <div ref={workspace}>
    <PageHeader title="Job Referrals" description="Browse employment referrals, employers, positions and issue dates." />
    <aside aria-label="Job Referrals demonstration data notice" className="mb-6 rounded-lg border border-primary/20 bg-accent p-4">
      <p className="font-medium text-accent-foreground">Demonstration data only · Temporary workspace</p>
      <p className="mt-1 text-sm text-accent-foreground">These {records.length} fictional records are not real government records. No live Supabase records are loaded or saved.</p>
      <p className="mt-2 text-sm text-accent-foreground">Authorized demo edits exist in memory only. Reloading or leaving the workspace discards them. Deletion, imports, exports and person matching are not enabled. No live referral writes occur.</p>
    </aside>
    <div className="mb-4"><JobReferralRecordForm allowed={capabilities.create} onSave={async values => {
      submissionId.current ??= crypto.randomUUID();
      const result = store.create(values, capabilities, submissionId.current);
      if (result.ok) { submissionId.current = null; setFeedback("Job-referral demo record created in this tab only. Reloading clears changes. Current filters may hide it."); }
      return result;
    }} /></div>
    {selected && <JobReferralRecordForm key={selected.id} allowed={capabilities.update} record={selected} open={editOpen} onOpenChange={setEditOpen}
      finalFocus={() => editTrigger.current?.isConnected ? editTrigger.current : workspace.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? false}
      onSave={async values => {
        const result = store.update(selected.id, values, capabilities);
        if (result.ok) setFeedback("Job-referral demo record updated in this tab only. Reloading clears changes. Current filters may hide it.");
        return result;
      }} />}
    {feedback && <p role="status" className="mb-4 text-sm text-primary">{feedback}</p>}
    <p className="type-helper mb-3">Select a name for details. Closing a dialog preserves table state. UUIDs identify referrals, not matched persons. Job Seeker links are optional proposals; this demo does not load or select linked records.</p>
    <RecordsTable label="Job Referrals demonstration records" records={records} columns={columns} getRowId={getRowId}
      searchValues={jobReferralSearchValues} filter={filter} emptyTitle="No Job Referrals demonstration records"
      emptyDescription="No fictional job-referral records are available in this preview." />
  </div>;
}

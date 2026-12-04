"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn } from "@/components/records/data-table";
import { PermissionAction } from "@/components/records/permission-action";
import { ConfirmationDialog } from "@/components/records/confirmation-dialog";
import { DirectoryExport } from "@/components/records/directory-export";
import { recordDetailValue } from "@/lib/records/detail";
import type { CdspCapabilities } from "./capabilities";
import type { CdspScheduleRecord } from "./schedule";
import { cdspScheduleSearchValues } from "./schedule";
import { CdspScheduleForm } from "./cdsp-schedule-form";
import { archiveCdspActivity, createCdspApplication, editCdspApplication, restoreCdspActivity } from "./persistence/actions";

type TrashRecord = CdspScheduleRecord & { deletedAt: string };

export function CdspScheduleWorkspace({
  records,
  trash,
  capabilities,
  loadError = false,
}: {
  records: readonly CdspScheduleRecord[];
  trash: readonly TrashRecord[];
  capabilities: CdspCapabilities;
  loadError?: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<CdspScheduleRecord | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const submissionId = useRef<string | null>(null);
  const columns = useMemo<readonly RecordColumn<CdspScheduleRecord>[]>(() => [
    { id: "recordNumber", label: "#", value: row => String(row.recordNumber) },
    { id: "activityDate", label: "Date", value: row => row.activityDate },
    { id: "school", label: "School", value: row => row.school },
    { id: "participants", label: "Participants", value: row => row.participants ?? "", render: row => recordDetailValue(row.participants ?? "Not specified") },
    ...(capabilities.update || capabilities.archive ? [{
      id: "actions",
      label: "Actions",
      sortable: false,
      value: () => "",
      render: (row: CdspScheduleRecord) => <div className="flex flex-wrap gap-2">
        {capabilities.update && <PermissionAction allowed variant="outline" size="sm"
          aria-label={`Edit CDSP schedule record ${row.recordNumber}`} onClick={() => {
            setEditing(row);
            setEditOpen(true);
          }}>Edit</PermissionAction>}
        {capabilities.archive && <ConfirmationDialog allowed destructive intent="delete" triggerLabel="Delete"
          triggerVariant="outline" title={`Move schedule record ${row.recordNumber} to Recently Deleted?`}
          description="The record will leave the active CDSP schedule and can be restored from Recently Deleted. It will not be permanently deleted."
          confirmLabel="Move to Recently Deleted" pendingLabel="Moving..." successMessage={false}
          onConfirm={async () => {
            const result = await archiveCdspActivity({ id: row.id, expectedVersion: row.version });
            if (!result.ok) throw new Error("CDSP record was not deleted");
            toast.success("CDSP record moved to Recently Deleted.");
            router.refresh();
          }} />}
      </div>,
    }] : []),
  ], [capabilities.archive, capabilities.update, router]);

  if (!capabilities.view) return <p role="alert">CDSP access is unavailable.</p>;
  return <div className="space-y-5">
    <PageHeader title="CDSP" description="Manage the 2026 school activity schedule." />
    {loadError ? <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">
      CDSP records could not be loaded. No sample data is being shown. Contact an administrator or try again later.
    </p> : <>
      <div className="flex flex-wrap items-center gap-2">
        <CdspScheduleForm allowed={capabilities.create} onSave={async values => {
          submissionId.current ??= crypto.randomUUID();
          const result = await createCdspApplication({ submissionId: submissionId.current, values });
          if (result.ok) {
            submissionId.current = null;
            setFeedback("CDSP schedule record added.");
            router.refresh();
          }
          return result.ok ? { ok: true } : { ok: false, reason: result.error };
        }} />
        <DirectoryExport program="CDSP" directory="Schedule" endpoint="/cdsp/export" query={{}} allowed={capabilities.export} label="Export" />
      </div>
      {editing && <CdspScheduleForm key={`${editing.id}:${editing.version}`} allowed={capabilities.update} record={editing}
        open={editOpen} onOpenChange={setEditOpen} onSave={async values => {
          const result = await editCdspApplication({ id: editing.id, expectedVersion: editing.version, values });
          if (result.ok) {
            setFeedback("CDSP schedule record updated.");
            router.refresh();
          }
          return { ok: result.ok };
        }} />}
      {feedback && <p role="status" className="text-sm text-primary">{feedback}</p>}
      <RecordsTable label="CDSP schedule records" records={records} columns={columns} getRowId={row => row.id}
        searchValues={cdspScheduleSearchValues} emptyTitle="No CDSP schedule records"
        emptyDescription="Add a schedule record to get started." />
      {capabilities.restore && <section aria-label="Recently Deleted CDSP records" className="space-y-3 rounded-xl border bg-card p-4">
        <div>
          <h2 className="font-semibold">Recently Deleted</h2>
          <p className="text-sm text-muted-foreground">Records remain recoverable until restored. They are not permanently deleted.</p>
        </div>
        {trash.length ? <ul className="divide-y">
          {trash.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p>{row.school} · {row.activityDate} · {row.participants ?? "Not specified"}</p>
              <p className="text-xs text-muted-foreground">Record #{row.recordNumber} · Deleted {new Date(row.deletedAt).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</p>
            </div>
            <ConfirmationDialog allowed intent="restore" triggerLabel="Restore" title={`Restore ${row.school}?`}
              description="This record will return to the active CDSP schedule with its original number and information."
              confirmLabel="Restore record" pendingLabel="Restoring..." successMessage={false} onConfirm={async () => {
                const result = await restoreCdspActivity({ id: row.id, expectedVersion: row.version });
                if (!result.ok) throw new Error("CDSP record was not restored");
                toast.success("CDSP record restored.");
                router.refresh();
              }} />
          </li>)}
        </ul> : <p className="text-sm text-muted-foreground">No deleted CDSP records.</p>}
      </section>}
    </>}
  </div>;
}

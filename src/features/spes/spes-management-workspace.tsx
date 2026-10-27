"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Award, BriefcaseBusiness, CheckCircle2, ClipboardList, GraduationCap, Info, Users } from "lucide-react";
import { AppBreadcrumbs } from "@/components/layout/app-breadcrumbs";
import { NavigationPending } from "@/components/layout/navigation-pending";
import { MotionSurface } from "@/components/motion/surface";
import { PermissionAction } from "@/components/records/permission-action";
import { RecordColumn, RecordsTable } from "@/components/records/data-table";
import { recordDetailValue } from "@/lib/records/detail";
import { spesAllowanceSortValue, spesSearchValues, type SpesDemoRecord } from "./demo-records";
import type { SpesDemoCapabilities } from "./demo-capabilities";
import { createSpesDemoStore } from "./demo-store";
import { SpesRecordDetail } from "./spes-record-detail";
import { SpesRecordForm } from "./spes-record-form";
import { SpesStatusBadge } from "./spes-status-badge";

export type SpesDirectory = "Beneficiaries" | "Applicants";

const DIRECTORY_STATUSES: Record<SpesDirectory, readonly SpesDemoRecord["applicationStatus"][]> = {
  Beneficiaries: ["Deployed", "Completed"],
  Applicants: ["Applied", "Endorsed"],
};

const getRowId = (row: SpesDemoRecord) => row.id;

export function SpesManagementWorkspace({
  records: initialRecords,
  capabilities,
  directory,
}: {
  records: readonly SpesDemoRecord[];
  capabilities: SpesDemoCapabilities;
  directory: SpesDirectory;
}) {
  const [store] = useState(() => createSpesDemoStore(initialRecords));
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [editing, setEditing] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const submissionId = useRef<string | null>(null);
  const beneficiary = directory === "Beneficiaries";
  const directoryRecords = useMemo(
    () => records.filter(record => DIRECTORY_STATUSES[directory].includes(record.applicationStatus)),
    [records, directory],
  );
  const columns = useMemo<readonly RecordColumn<SpesDemoRecord>[]>(() => [
    {
      id: "studentName",
      label: beneficiary ? "Beneficiary" : "Applicant",
      value: row => row.studentName,
      render: row => <div className="min-w-40"><SpesRecordDetail recordId={row.id} records={records} /><p className="mt-1 text-xs text-muted-foreground">Fictional · temporary record</p></div>,
    },
    { id: "school", label: "School", value: row => row.school ?? "", render: row => recordDetailValue(row.school) },
    { id: "assignedEmployer", label: beneficiary ? "Host Employer" : "Preferred Employer", value: row => row.assignedEmployer ?? "", render: row => recordDetailValue(row.assignedEmployer) },
    { id: "allowance", label: "Allowance", value: spesAllowanceSortValue, render: row => recordDetailValue(row.allowance) },
    { id: "applicationStatus", label: beneficiary ? "Participation Status" : "Application Status", value: row => row.applicationStatus, render: row => <SpesStatusBadge status={row.applicationStatus} /> },
    ...(capabilities.update ? [{
      id: "actions", label: "Actions", sortable: false, value: () => "",
      render: (row: SpesDemoRecord) => <PermissionAction allowed variant="outline" size="sm" aria-label={`Edit SPES ${row.studentName} · ${row.id}`} onClick={event => {
        editTrigger.current = event.currentTarget;
        setEditing(row.id);
        setEditOpen(true);
      }}>Edit</PermissionAction>,
    }] : []),
  ], [beneficiary, capabilities.update, records]);
  const selected = records.find(record => record.id === editing);
  const statusOptions = DIRECTORY_STATUSES[directory].map(value => ({ value, label: value }));
  const summary = {
    records: directoryRecords.length,
    schools: new Set(directoryRecords.map(record => record.school).filter(Boolean)).size,
    employers: new Set(directoryRecords.map(record => record.assignedEmployer).filter(Boolean)).size,
  };

  if (!capabilities.view) return <p role="alert">SPES access is unavailable.</p>;

  return <div ref={root} className="grid min-w-0 gap-4 sm:gap-5">
    <header className="grid gap-4">
      <AppBreadcrumbs items={[{ label: "SPES", href: "/programs/spes/beneficiaries" }, { label: directory }]} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-primary/10 bg-primary/10 text-primary sm:size-13">
            {beneficiary ? <Users aria-hidden="true" className="size-5" /> : <ClipboardList aria-hidden="true" className="size-5" />}
          </span>
          <div className="min-w-0"><p className="mb-1 text-[10px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">SPES Program</p><h1 tabIndex={-1} className="type-page-title">SPES {directory}</h1></div>
        </div>
        {!beneficiary && <SpesRecordForm allowed={capabilities.create} onSave={async values => {
          submissionId.current ??= crypto.randomUUID();
          const result = store.create(values, capabilities, submissionId.current);
          if (result.ok) { submissionId.current = null; setFeedback("SPES applicant added to this temporary workspace only."); }
          return result;
        }} />}
      </div>
      <p className="max-w-3xl text-sm text-muted-foreground">{beneficiary ? "Track students deployed to approved host employers and those who completed their SPES participation." : "Review student applications for the Special Program for Employment of Students before placement."}</p>
      <nav aria-label="SPES directory views" className="flex w-fit max-w-full gap-1 rounded-xl border bg-card/65 p-1 text-sm">
        {(["Beneficiaries", "Applicants"] as const).map(view => <Link key={view} href={`/programs/spes/${view.toLowerCase()}`} aria-current={directory === view ? "page" : undefined} className={`relative rounded-lg py-2 pr-6 pl-3 font-medium ${directory === view ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}>{view}<NavigationPending /></Link>)}
      </nav>
    </header>
    <aside aria-label="Temporary SPES workspace notice" className="flex items-start gap-3 rounded-xl border border-info-foreground/15 bg-info/65 px-4 py-3 text-xs leading-relaxed text-info-foreground"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><div><p className="font-semibold">Fictional temporary workspace · Hosted persistence disabled</p><p className="mt-1">{directoryRecords.length} temporary {directory.toLowerCase()}. No live student, school, employer or allowance records are loaded. Changes clear on reload.</p></div></aside>
    <section aria-label="SPES directory summary" className="grid grid-cols-2 gap-2.5 xl:grid-cols-3">
      {[{ label: `SPES ${directory}`, value: summary.records, icon: beneficiary ? Users : ClipboardList, hint: beneficiary ? "Deployed or completed" : "Applied or endorsed" }, { label: "Schools represented", value: summary.schools, icon: GraduationCap, hint: "From temporary records" }, { label: beneficiary ? "Host employers" : "Employer preferences", value: summary.employers, icon: beneficiary ? BriefcaseBusiness : Award, hint: "Placement information" }].map(({ label, value, icon: Icon, hint }) => <div key={label} className="glass-surface min-w-0 rounded-2xl border p-3 sm:p-4"><div className="mb-3 flex items-center justify-between gap-2"><span className="text-xs font-medium leading-snug text-muted-foreground">{label}</span><span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary"><Icon aria-hidden="true" className="size-4" /></span></div><p className="font-heading text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</p><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{hint}</p></div>)}
    </section>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-heading text-base font-semibold"><BriefcaseBusiness aria-hidden="true" className="size-4 text-primary" />{beneficiary ? "Beneficiary" : "Applicant"} directory</h2><span className="flex items-center gap-1.5 text-xs text-muted-foreground"><CheckCircle2 aria-hidden="true" className="size-3.5" />SPES placement view</span></div>
    {feedback && <MotionSurface kind="micro"><p role="status" className="flex items-start gap-2 rounded-xl border border-success-foreground/15 bg-success p-3 text-sm text-success-foreground"><CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{feedback}</p></MotionSurface>}
    {selected && <SpesRecordForm key={selected.id} allowed={capabilities.update} record={selected} open={editOpen} onOpenChange={setEditOpen} finalFocus={() => editTrigger.current?.isConnected ? editTrigger.current : root.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? false} onSave={async values => { const result = store.update(selected.id, values, capabilities); if (result.ok) setFeedback("SPES record updated in this temporary workspace only."); return result; }} />}
    <RecordsTable presentation="directory" label={`SPES ${directory.toLowerCase()} records`} records={directoryRecords} columns={columns} getRowId={getRowId} searchValues={spesSearchValues} filters={[{ label: beneficiary ? "Participation status" : "Application status", allLabel: beneficiary ? "All participation statuses" : "All application statuses", options: statusOptions, value: row => row.applicationStatus }]} emptyTitle={`No SPES ${directory.toLowerCase()}`} emptyDescription={beneficiary ? "Deployed and completed SPES participants will appear here." : capabilities.create ? "Use Add SPES application to register a fictional student applicant." : "No temporary SPES applicants are available."} />
  </div>;
}

"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { CalendarDays, CheckCircle2, ClipboardList, Files, Info, Layers3, ShieldCheck, TriangleAlert, Users } from "lucide-react";
import { AppBreadcrumbs } from "@/components/layout/app-breadcrumbs";
import { MotionSurface } from "@/components/motion/surface";
import { RecordsTable, type RecordColumn } from "@/components/records/data-table";
import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { FeedbackState } from "@/components/feedback/feedback-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { TUPAD_SOURCE_BATCHES, managedName, type ManagedRecord, type TupadCategory } from "./model";
import { TupadCreateForm } from "./create-form";
import { batchLabel, managedDetailSections, temporarySummary } from "./presentation";
import { useTupadManagement } from "./session";

const search=(row:ManagedRecord)=>[managedName(row.values),row.values.tupadId,row.values.barangay,row.values.municipality,String(row.year)];
const getId=(row:ManagedRecord)=>row.id;

function ManagedDetail({record,action=false}:{record:ManagedRecord;action?:boolean}){
  const name=managedName(record.values);
  return <RecordDetailDialog presentation="drawer" actionMenu={action} triggerLabel={action?`Record actions for ${name}`:`View ${name}`}
    trigger={<span className="font-semibold">{name}</span>}
    title="TUPAD record details" description="Fictional temporary record. Hosted persistence is disabled."
    status={<div className="flex flex-wrap gap-2"><StatusBadge status={record.category} variant="info"/><StatusBadge status={record.workflowStatus??"Not provided"} variant="warning"/></div>}
    notice={<p className="mb-6 rounded-xl border bg-accent/60 p-3 text-sm text-muted-foreground">Manual entry only. Missing information is not a zero or proof of payment. Batch labels are administrative descriptions.</p>}
    sections={managedDetailSections(record)}/>;
}
export function TupadManagementWorkspace({category}:{category:TupadCategory}){
  const session=useTupadManagement(),[feedback,setFeedback]=useState("");
  const root=useRef<HTMLDivElement>(null);
  const records=useMemo(()=>session.records.filter(row=>row.category===category),[session.records,category]);
  const summary=temporarySummary(records),beneficiary=category==="Beneficiaries";
  const columns=useMemo<RecordColumn<ManagedRecord>[]>(()=>[
    {id:"name",label:beneficiary?"Beneficiary":"Applicant",value:row=>managedName(row.values),render:row=><div className="min-w-40"><ManagedDetail record={row}/><p className="mt-1 text-xs text-muted-foreground">Fictional · temporary record</p></div>},
    {id:"tupadId",label:"TUPAD ID",value:row=>row.values.tupadId},
    {id:"year",label:"Year",value:row=>String(row.year)},
    {id:"batch",label:"Batch",value:batchLabel,render:row=><span className="inline-flex min-w-32 rounded-lg border bg-accent/50 px-2 py-1 text-xs font-medium">{batchLabel(row)}</span>},
    {id:"workflow",label:"Workflow status",value:row=>row.workflowStatus??"Not provided",render:row=><StatusBadge status={row.workflowStatus??"Not provided"} variant="warning"/>},
    ...(beneficiary?[{id:"days",label:"Workdays",value:(row:ManagedRecord)=>row.values.daysWorked||"Not provided"}]:[{id:"participation",label:"Participation",value:()=>"Manual entry"}]),
    {id:"review",label:"Review",value:row=>row.duplicateWarning?"Reviewed candidate":"None detected",render:row=>row.duplicateWarning?<StatusBadge status="Reviewed candidate" variant="warning"/>:<span className="text-xs text-muted-foreground">None detected</span>},
    {id:"actions",label:"Actions",value:()=>"",sortable:false,render:row=><ManagedDetail record={row} action/>},
  ],[beneficiary]);
  if(!session.capabilities.view)return <div role="alert"><FeedbackState variant="forbidden" title="TUPAD records are not available" description="Contact an administrator to review your program access."/></div>;
  const singular=beneficiary?"Beneficiary":"Applicant";
  const returnFocus=()=>Array.from(root.current?.querySelectorAll("button")??[]).find(button=>button.textContent===`Add ${singular}`)??false;
  const addForm=<TupadCreateForm category={category} finalFocus={returnFocus} onCreated={setFeedback}/>;
  const stats=[{label:`Temporary ${category.toLowerCase()}`,value:summary.records,icon:beneficiary?Users:ClipboardList,hint:"Current workspace only"},
    {label:"Batches represented",value:summary.batches,icon:Layers3,hint:"Administrative source groups"},
    {label:"Years represented",value:summary.years,icon:CalendarDays,hint:"From temporary records"},
    {label:"Review-flagged records",value:summary.review,icon:TriangleAlert,hint:"Candidates retained separately"}];
  return <div ref={root} className="tupad-management grid min-w-0 gap-4 sm:gap-5">
    <header className="grid gap-4">
      <AppBreadcrumbs items={[{label:"TUPAD Management",href:"/programs/tupad/beneficiaries"},{label:category}]}/>
      <div className="flex flex-wrap items-center justify-between gap-4"><div className="flex min-w-0 items-center gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-primary/10 bg-primary/10 text-primary sm:size-13">{beneficiary?<Users aria-hidden="true" className="size-5"/>:<ClipboardList aria-hidden="true" className="size-5"/>}</span><div className="min-w-0"><p className="mb-1 text-[10px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">TUPAD Management</p><h1 className="type-page-title">TUPAD {category}</h1></div></div><div className="tupad-primary-action">{addForm}</div></div>
      <p className="max-w-3xl text-sm text-muted-foreground">{beneficiary?"A clear directory of beneficiary participations, organized by year and administrative batch.":"Review applicant registrations and separate participations without inferring outcomes or payment."}</p>
      <nav aria-label="TUPAD management views" className="flex w-fit max-w-full gap-1 rounded-xl border bg-card/65 p-1 text-sm">{(["Beneficiaries","Applicants"] as const).map(view=><Link key={view} href={`/programs/tupad/${view.toLowerCase()}`} aria-current={category===view?"page":undefined} className={`rounded-lg px-3 py-2 font-medium ${category===view?"bg-primary text-primary-foreground shadow-sm":"text-muted-foreground hover:bg-accent hover:text-foreground"}`}>{view}</Link>)}</nav>
    </header>
    <aside aria-label="Temporary TUPAD workspace notice" className="flex items-start gap-3 rounded-xl border border-info-foreground/15 bg-info/65 px-4 py-3 text-xs leading-relaxed text-info-foreground"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0"/><div><p className="font-semibold">Fictional temporary workspace · Hosted persistence disabled</p><p className="mt-1">{records.length} temporary {category.toLowerCase()}. No originals loaded. Clears on reload, hidden tab or leaving TUPAD; no database or browser storage.</p></div></aside>
    <section aria-label="Temporary workspace summary" className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">{stats.map(({label,value,icon:Icon,hint})=><div key={label} className="glass-surface min-w-0 rounded-2xl border p-3 sm:p-4"><div className="mb-3 flex items-center justify-between gap-2"><span className="text-xs font-medium leading-snug text-muted-foreground">{label}</span><span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary"><Icon aria-hidden="true" className="size-4"/></span></div><p className="font-heading text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</p><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{hint}</p></div>)}</section>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-heading text-base font-semibold"><Files aria-hidden="true" className="size-4 text-primary"/>{beneficiary?"Beneficiary":"Applicant"} directory</h2><span className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck aria-hidden="true" className="size-3.5"/>Authorized temporary preview</span></div>
    {feedback&&<MotionSurface kind="micro"><p role="status" className="flex items-start gap-2 rounded-xl border border-success-foreground/15 bg-success p-3 text-sm text-success-foreground"><CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0"/>{feedback}</p></MotionSurface>}
    <RecordsTable presentation="directory" label={`TUPAD ${category.toLowerCase()} temporary records`} records={records} columns={columns} getRowId={getId} searchValues={search}
      filters={[{label:"Year",options:[2026,2025,2024].map(year=>({value:String(year),label:String(year)})),value:row=>String(row.year)},
        {label:"Batch",options:TUPAD_SOURCE_BATCHES.map(batch=>({value:batch.id,label:batch.label})),value:row=>row.batchId},
        {label:"Workflow status",options:["Pending","Approved","Released","Completed"].map(status=>({value:status,label:status})),value:row=>row.workflowStatus??""}]}
      emptyTitle={`No temporary ${category.toLowerCase()}`} emptyDescription={session.capabilities.create?`Use Add ${singular} to preview a fictional participation. Real source records remain reserved for an approved private migration.`:"No temporary records are available. Creation is restricted to specifically authorized users."}/>
  </div>;
}

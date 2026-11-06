"use client";
import { RecentlyDeletedApplicants, DeleteApplicantButton } from "./trash-panel";
import type { ApplicantTrashPage } from "./lifecycle";
import Link from "next/link";
import { NavigationPending } from "@/components/layout/navigation-pending";
import { useMemo, useRef, useState } from "react";
import { CalendarDays, CheckCircle2, ClipboardList, Files, Info, Layers3, ShieldCheck, TriangleAlert, Users } from "lucide-react";
import { AppBreadcrumbs } from "@/components/layout/app-breadcrumbs";
import { MotionSurface } from "@/components/motion/surface";
import { RecordsTable, type RecordColumn } from "@/components/records/data-table";
import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { FeedbackState } from "@/components/feedback/feedback-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { APPLICATION_DECISIONS, TUPAD_SOURCE_BATCHES, managedDirectory, managedName, nextApplicationDecision, type DecisionInput, type ManagedRecord, type TupadCategory } from "./model";
import { Button } from "@/components/ui/button";
import { TupadDecisionDialog, DECISION_LABELS } from "./decision-dialog";
import { TupadDirectoryTable } from "./directory-table";
import type { TupadDirectoryPage } from "./live-records.server";
import { TupadEditForm } from "./edit-form";
import { TupadCreateForm } from "./create-form";
import { batchLabel, managedDetailSections, temporarySummary } from "./presentation";
import { useTupadManagement } from "./session";

const search=(row:ManagedRecord)=>[managedName(row.values),row.values.tupadId,row.values.barangay,row.values.municipality,String(row.year)];
const getId=(row:ManagedRecord)=>row.id;

function ManagedDetail({record,action=false,onDecision}:{record:ManagedRecord;action?:boolean;onDecision:(record:ManagedRecord,action:DecisionInput["action"])=>void}){
  const session=useTupadManagement();
  const [loaded,setLoaded]=useState<ManagedRecord|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState("");
  const display=loaded??record;
  const name=managedName(record.values);
  return <RecordDetailDialog presentation="drawer" actionMenu={action} triggerLabel={action?`Record actions for ${name}`:`View ${name}`}
    trigger={<span className="font-semibold">{name}</span>}
    title="TUPAD record details" description="Imported TUPAD record. Source values are shown as recorded."
    status={<div className="flex flex-wrap gap-2"><StatusBadge status={managedDirectory(record)} variant="info"/><DecisionBadge record={record}/></div>}
    notice={<p className="mb-6 rounded-xl border bg-accent/60 p-3 text-sm text-muted-foreground">Recorded information only. Missing information is not a zero or proof of payment. Original source references are retained.</p>}
    onOpenChange={open=>{if(open&&session.detail){setLoading(true);setError("");session.detail(record.id,managedDirectory(record)).then(setLoaded).catch(()=>setError("Details could not be loaded. Close and retry.")).finally(()=>setLoading(false));}}}
    sections={session.persistent&&!loaded?[]:managedDetailSections(display)} footerActions={close=><>
      {loading&&<p role="status">Loading details…</p>}{error&&<p role="alert">{error}</p>}{loaded?.historyAvailable===false&&session.persistent&&<p className="text-xs text-muted-foreground">Decision history requires the restricted application connection.</p>}
      {session.persistent&&loaded&&loaded.participationKind==="MANUAL_ENTRY"&&loaded.category==="Applicants"&&loaded.applicationDecision!=="Approved"&&<DeleteApplicantButton id={loaded.id} version={loaded.version} onDeleted={close}/>}
      {session.persistent&&loaded&&session.capabilities.update&&<TupadEditForm record={loaded} onSaved={()=>{setLoaded(null);close();}}/>}{(["approve","not_approve","reopen"] as const).filter(action=>record.participationKind==="MANUAL_ENTRY"&&record.category==="Applicants"&&nextApplicationDecision(record.applicationDecision,action)&&(action==="reopen"?session.capabilities.reopen:session.capabilities.decide)).map(action=><Button key={action} variant={action==="approve"?"default":"outline"} onClick={()=>{close();onDecision(record,action);}}>{DECISION_LABELS[action]}</Button>)}</>}/>;
}
function DecisionBadge({record}:{record:ManagedRecord}){return <StatusBadge status={record.applicationDecision??"No recorded decision"} variant={record.applicationDecision==="Approved"?"success":record.applicationDecision==="Not Approved"?"neutral":"warning"}/>;}
export function TupadManagementWorkspace({category,initialRecords=[],directoryPage,trashPage,historical=false}:{category:TupadCategory;initialRecords?:readonly ManagedRecord[];directoryPage?:TupadDirectoryPage;trashPage?:ApplicantTrashPage;historical?:boolean}){
  const session=useTupadManagement(),[feedback,setFeedback]=useState("");
  const [decision,setDecision]=useState<{record:ManagedRecord;action:DecisionInput["action"]}|null>(null);
  const chooseDecision=(record:ManagedRecord,action:DecisionInput["action"])=>setDecision({record,action});
  const root=useRef<HTMLDivElement>(null);
  const records=useMemo(()=>[...initialRecords,...session.records].filter(row=>managedDirectory(row)===category),[initialRecords,session.records,category]);
  const summary=directoryPage?.summary??temporarySummary(records),beneficiary=category==="Beneficiaries";
  const columns=useMemo<RecordColumn<ManagedRecord>[]>(()=>[
    {id:"name",label:beneficiary?"Beneficiary":"Applicant",value:row=>managedName(row.values),render:row=><div className="min-w-40"><ManagedDetail record={row} onDecision={chooseDecision}/><p className="mt-1 text-xs text-muted-foreground">Imported from Supabase</p></div>},
    {id:"tupadId",label:"TUPAD ID",value:row=>row.values.tupadId},
    {id:"year",label:"Year",value:row=>String(row.year)},
    {id:"batch",label:"Batch",value:batchLabel,render:row=><span className="inline-flex min-w-32 rounded-lg border bg-accent/50 px-2 py-1 text-xs font-medium">{batchLabel(row)}</span>},
    {id:"workflow",label:"Workflow status",value:row=>row.workflowStatus??"Not provided",render:row=><StatusBadge status={row.workflowStatus??"Not provided"} variant="warning"/>},
    {id:"decision",label:"Application decision",value:row=>row.applicationDecision??"No recorded decision",render:row=><DecisionBadge record={row}/>},
    ...(beneficiary?[{id:"days",label:"Workdays",value:(row:ManagedRecord)=>row.values.daysWorked||"Not provided"}]:[{id:"participation",label:"Participation",value:(row:ManagedRecord)=>row.participationKind}]),
    {id:"review",label:"Review",value:row=>row.duplicateWarning?"Review flagged":"None detected",render:row=>row.duplicateWarning?<StatusBadge status="Review flagged" variant="warning"/>:<span className="text-xs text-muted-foreground">None detected</span>},
    {id:"actions",label:"Actions",value:()=>"",sortable:false,render:row=><ManagedDetail record={row} action onDecision={chooseDecision}/>},
  ],[beneficiary]);
  if(!session.capabilities.view)return <div role="alert"><FeedbackState variant="forbidden" title="TUPAD records are not available" description="Contact an administrator to review your program access."/></div>;
  const returnFocus=()=>Array.from(root.current?.querySelectorAll("button")??[]).find(button=>button.textContent==="Add Participant")??false;
  const addForm=!beneficiary&&<TupadCreateForm finalFocus={returnFocus} onCreated={setFeedback}/>;
  const stats=[{label:`Total ${category.toLowerCase()}`,value:summary.records,icon:beneficiary?Users:ClipboardList,hint:"Imported Supabase records"},
    {label:"Batches represented",value:summary.batches,icon:Layers3,hint:"Administrative source groups"},
    {label:"Years represented",value:summary.years,icon:CalendarDays,hint:"Imported program years"},
    {label:"Review-flagged records",value:summary.review,icon:TriangleAlert,hint:"Candidates retained separately"}];
  return <div ref={root} className="tupad-management grid min-w-0 gap-4 sm:gap-5">
    <header className="grid gap-4">
      <AppBreadcrumbs items={[{label:"TUPAD Management",href:"/programs/tupad/beneficiaries"},{label:category}]}/>
      <div className="flex flex-wrap items-center justify-between gap-4"><div className="flex min-w-0 items-center gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-primary/10 bg-primary/10 text-primary sm:size-13">{beneficiary?<Users aria-hidden="true" className="size-5"/>:<ClipboardList aria-hidden="true" className="size-5"/>}</span><div className="min-w-0"><p className="mb-1 text-[10px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">TUPAD Management</p><h1 tabIndex={-1} className="type-page-title">TUPAD {category}</h1></div></div><div className="tupad-primary-action">{addForm}</div></div>
      <p className="max-w-3xl text-sm text-muted-foreground">{beneficiary?"A clear directory of beneficiary participations, organized by year and administrative batch.":"Review applicant registrations and separate participations without inferring outcomes or payment."}</p>
      <nav aria-label="TUPAD management views" className="flex w-fit max-w-full gap-1 rounded-xl border bg-card/65 p-1 text-sm">{(["Beneficiaries","Applicants"] as const).map(view=><Link key={view} href={historical?`/programs/tupad/historical?directory=${view}`:`/programs/tupad/${view.toLowerCase()}`} aria-label={view} aria-current={category===view?"page":undefined} className={`relative rounded-lg py-2 pr-6 pl-3 font-medium ${category===view?"bg-primary text-primary-foreground shadow-sm":"text-muted-foreground hover:bg-accent hover:text-foreground"}`}>{view}<NavigationPending/></Link>)}</nav>
    </header>
    <aside aria-label="Live TUPAD data notice" className="flex items-start gap-3 rounded-xl border border-info-foreground/15 bg-info/65 px-4 py-3 text-xs leading-relaxed text-info-foreground"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0"/><div><p className="font-semibold">{historical?"Historical Production records · Read only":"Connected Supabase data"}</p><p className="mt-1">{directoryPage?.total??records.length} {category.toLowerCase()} matched in the connected TUPAD database.</p>{historical?<p className="mt-1 font-medium">Original imported records only. Development applicants are saved separately in app_staging and are not included here.</p>:session.persistent&&!session.capabilities.writable&&<p className="mt-1 font-medium">Read-only: a restricted TUPAD write connection must be configured before records can be added, edited or decided.</p>}</div></aside>
    <section aria-label="TUPAD directory summary" className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">{stats.map(({label,value,icon:Icon,hint})=><div key={label} className="glass-surface min-w-0 rounded-2xl border p-3 sm:p-4"><div className="mb-3 flex items-center justify-between gap-2"><span className="text-xs font-medium leading-snug text-muted-foreground">{label}</span><span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary"><Icon aria-hidden="true" className="size-4"/></span></div><p className="font-heading text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</p><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{hint}</p></div>)}</section>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-heading text-base font-semibold"><Files aria-hidden="true" className="size-4 text-primary"/>{beneficiary?"Beneficiary":"Applicant"} directory</h2><span className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck aria-hidden="true" className="size-3.5"/>Connected Supabase data</span></div>
    {feedback&&<MotionSurface kind="micro"><p role="status" className="flex items-start gap-2 rounded-xl border border-success-foreground/15 bg-success p-3 text-sm text-success-foreground"><CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0"/>{feedback}</p></MotionSurface>}
    {directoryPage?<TupadDirectoryTable page={directoryPage} columns={columns} includeDirectory={historical}/>:<RecordsTable presentation="directory" label={`TUPAD ${category.toLowerCase()} records`} records={records} columns={columns} getRowId={getId} searchValues={search}
      filters={[{label:"Application decision",allLabel:"All decisions",options:APPLICATION_DECISIONS.map(value=>({value,label:value})),value:row=>row.applicationDecision??""},{label:"Year",allLabel:"All years",options:[2026,2025,2024].map(year=>({value:String(year),label:String(year)})),value:row=>String(row.year)},
        {label:"Batch",allLabel:"All batches",options:TUPAD_SOURCE_BATCHES.map(batch=>({value:batch.id,label:batch.label})),value:row=>row.batchId},
        {label:"Workflow status",allLabel:"All workflow statuses",options:["Pending","Approved","Released","Completed"].map(status=>({value:status,label:status})),value:row=>row.workflowStatus??""}]}
      emptyTitle={`No ${category.toLowerCase()} records`} emptyDescription={beneficiary?"Approved participants will appear here. Historical classifications remain unchanged.":session.capabilities.create?"Use Add Participant to register an applicant for Pending Review.":"No applicant records are available."}/>}
    {!beneficiary&&trashPage&&<RecentlyDeletedApplicants data={trashPage}/>}
    {decision&&<TupadDecisionDialog key={`${decision.record.id}:${decision.action}`} record={decision.record} action={decision.action} onClose={()=>setDecision(null)} onCompleted={setFeedback} finalFocus={()=>root.current?.querySelector<HTMLElement>("h1")??null}/>}
  </div>;
}

"use client";
import "@/components/records/program-dropdown.css";
import {Popover,PopoverTrigger,PopoverContent} from "@/components/ui/popover";
import {Ellipsis} from "lucide-react";
import { RecentlyDeletedApplicants, TupadRecordDelete } from "./trash-panel";
import type { ApplicantTrashPage } from "./lifecycle";
import { useMemo, useRef, useState } from "react";
import { CalendarDays, CheckCircle2, Eye, MapPin, ShieldCheck } from "lucide-react";
import { ProgramManagementHeader, RecordIdentity, UnrecordedApplicationDate } from "@/components/records/program-management";
import { MotionSurface } from "@/components/motion/surface";
import { RecordsTable, type RecordColumn } from "@/components/records/data-table";
import { ApplicantApprovalSection } from "@/components/records/applicant-approval-section";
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

function ManagedDetail({record,action=false,icon=false,menu=false,onDecision}:{record:ManagedRecord;action?:boolean;icon?:boolean;menu?:boolean;onDecision:(record:ManagedRecord,action:DecisionInput["action"])=>void}){
  const session=useTupadManagement();
  const [loaded,setLoaded]=useState<ManagedRecord|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState("");
  const display=loaded??record;
  const name=managedName(record.values);
  const [menuOpen,setMenuOpen]=useState(false);
  if(action)return <Popover open={menuOpen} onOpenChange={open=>{setMenuOpen(open);if(open&&session.detail){setLoading(true);setError('');session.detail(record.id,managedDirectory(record)).then(setLoaded).catch(()=>setError('Details could not be loaded. Close and retry.')).finally(()=>setLoading(false));}}}><PopoverTrigger render={<Button variant="outline" size="icon" aria-label={`Record actions for ${name}`}/>}><Ellipsis aria-hidden="true"/></PopoverTrigger><PopoverContent align="end" className="program-action-popover program-dropdown-panel glass-surface motion-popup grid w-72 max-w-[calc(100vw-2rem)] gap-2 rounded-2xl border p-3 shadow-xl [&_button]:w-full [&_button]:justify-start"><div className="program-action-heading">Record actions</div><ManagedDetail menu record={loaded??record} onDecision={onDecision}/>{loading&&<p role="status">Loading actions…</p>}{error&&<p role="alert">{error}</p>}{loaded&&session.capabilities.update&&<TupadEditForm record={loaded} onSaved={()=>setMenuOpen(false)}/>}{record.participationKind==='MANUAL_ENTRY'&&record.category==='Applicants'&&nextApplicationDecision(record.applicationDecision,'approve')&&session.capabilities.approvalVisible&&<Button disabled={!session.capabilities.approve} title={!session.capabilities.approve?'Approval is unavailable until the restricted database connection and approval schema are verified.':undefined} onClick={()=>{setMenuOpen(false);onDecision(loaded??record,'approve');}}>Approve Applicant</Button>}<TupadRecordDelete record={loaded??record} onDeleted={()=>setMenuOpen(false)}/></PopoverContent></Popover>;

  return <RecordDetailDialog presentation="drawer" actionMenu={action} triggerLabel={action?`Record actions for ${name}`:`View ${name}`}
    trigger={icon?<Eye aria-hidden="true"/>:menu?"View Details":<span className="font-semibold">{name}</span>}
    title="TUPAD record details" description="Imported TUPAD record. Source values are shown as recorded."
    status={<div className="flex flex-wrap gap-2"><StatusBadge status={managedDirectory(record)} variant="info"/><DecisionBadge record={record}/></div>}
    notice={<p className="mb-6 rounded-xl border bg-accent/60 p-3 text-sm text-muted-foreground">Recorded information only. Missing information is not a zero or proof of payment. Original source references are retained.</p>}
    onOpenChange={open=>{if(open&&session.detail){setLoading(true);setError("");session.detail(record.id,managedDirectory(record)).then(setLoaded).catch(()=>setError("Details could not be loaded. Close and retry.")).finally(()=>setLoading(false));}}}
    sections={session.persistent&&!loaded?[]:managedDetailSections(display)} bottomContent={close=>display.participationKind==="MANUAL_ENTRY"&&display.category==="Applicants"&&nextApplicationDecision(display.applicationDecision,"approve")&&session.capabilities.approvalVisible?<ApplicantApprovalSection description="Approval moves this same applicant to Beneficiaries, preserving their record ID, source information, and application history."><Button className="applicant-approval-button" disabled={!session.capabilities.approve||loading||Boolean(error)||(session.persistent&&!loaded)} onClick={()=>{close();onDecision(display,"approve");}}>Approve Applicant</Button>{!session.capabilities.approve&&<p className="text-xs text-muted-foreground">Approval is unavailable until the restricted connection and approval schema are verified.</p>}</ApplicantApprovalSection>:null} footerActions={close=><>
      {loading&&<p role="status">Loading details…</p>}{error&&<p role="alert">{error}</p>}{loaded?.historyAvailable===false&&session.persistent&&<p className="text-xs text-muted-foreground">Decision history requires the restricted application connection.</p>}
      {session.persistent&&<TupadRecordDelete record={display} onDeleted={close}/>}
      {session.persistent&&loaded&&session.capabilities.update&&<TupadEditForm record={loaded} onSaved={()=>{setLoaded(null);close();}}/>}{(["not_approve","reopen"] as const).filter(action=>record.participationKind==="MANUAL_ENTRY"&&record.category==="Applicants"&&nextApplicationDecision(record.applicationDecision,action)&&(action==="reopen"?session.capabilities.reopen:session.capabilities.decide)).map(action=><Button key={action} variant="outline" onClick={()=>{close();onDecision(record,action);}}>{DECISION_LABELS[action]}</Button>)}</>}/>;
}
function DecisionBadge({record}:{record:ManagedRecord}){return <StatusBadge status={record.applicationDecision??"No recorded decision"} variant={record.applicationDecision==="Approved"?"success":record.applicationDecision==="Not Approved"?"neutral":"warning"}/>;}
export function TupadManagementWorkspace({category,initialRecords=[],directoryPage,trashPage,historical=false,counts,exportAllowed=false}:{category:TupadCategory;initialRecords?:readonly ManagedRecord[];directoryPage?:TupadDirectoryPage;trashPage?:ApplicantTrashPage;historical?:boolean;counts?:readonly {category:string;workflow:string|null;year:number;count:number}[];exportAllowed?:boolean}){
  const session=useTupadManagement(),[feedback,setFeedback]=useState("");
  const [decision,setDecision]=useState<{record:ManagedRecord;action:DecisionInput["action"]}|null>(null);
  const chooseDecision=(record:ManagedRecord,action:DecisionInput["action"])=>setDecision({record,action});
  const root=useRef<HTMLDivElement>(null);
  const records=useMemo(()=>[...initialRecords,...session.records].filter(row=>managedDirectory(row)===category),[initialRecords,session.records,category]);
  const summary=directoryPage?.summary??temporarySummary(records),beneficiary=category==="Beneficiaries";
  const columns=useMemo<RecordColumn<ManagedRecord>[]>(()=>[
    {id:"name",label:beneficiary?"Beneficiary":"Applicant",value:row=>managedName(row.values),render:row=><RecordIdentity name={managedName(row.values)} identifier={row.values.tupadId||`Record ${row.id.slice(0,8)}`} gender={row.values.sex} metadata={<>{row.participationKind.replaceAll("_"," ").toLowerCase()}{row.duplicateWarning&&" · Review flagged"}</>}><ManagedDetail record={row} onDecision={chooseDecision}/></RecordIdentity>},
    {id:"barangay",label:"Barangay",value:row=>row.values.barangay,render:row=><><span className="program-location"><MapPin aria-hidden="true"/>{row.values.barangay||"Not recorded"}</span>{row.values.municipality&&<p className="program-cell-note">{row.values.municipality}</p>}</>},
    {id:"year",label:"Program Year",value:row=>String(row.year),render:row=><><span className="program-year"><CalendarDays aria-hidden="true"/>{row.year}</span><p className="program-cell-note">{batchLabel(row)}</p>{beneficiary&&row.values.daysWorked&&<p className="program-cell-note">Workdays: {row.values.daysWorked}</p>}</>},
    {id:"decision",label:"Status",value:row=>row.applicationDecision??"No recorded decision",render:row=><><span className="program-status" data-status={row.applicationDecision??""}>{row.applicationDecision??"No recorded decision"}</span>{row.workflowStatus&&<p className="program-cell-note">Workflow: {row.workflowStatus}</p>}</>},
    {id:"date",label:"Date Applied",value:()=>"Not recorded",sortable:false,render:()=> <UnrecordedApplicationDate/>},
    {id:"actions",label:"Actions",value:()=>"",sortable:false,render:row=><div className="program-row-actions"><span className="program-icon-action"><ManagedDetail record={row} icon onDecision={chooseDecision}/></span><span className="program-icon-action"><ManagedDetail record={row} action onDecision={chooseDecision}/></span></div>},
  ],[beneficiary]);
  if(!session.capabilities.view)return <div role="alert"><FeedbackState variant="forbidden" title="TUPAD records are not available" description="Contact an administrator to review your program access."/></div>;
  const returnFocus=()=>Array.from(root.current?.querySelectorAll("button")??[]).find(button=>button.textContent==="Add Applicant")??false;
  const addForm=!beneficiary&&<TupadCreateForm finalFocus={returnFocus} onCreated={setFeedback}/>;
  const stats=[
    {label:"Applicants",value:counts?counts.filter(r=>r.category==="Applicants").reduce((n,r)=>n+r.count,0):!beneficiary?summary.records:null},
    {label:"Beneficiaries",value:counts?counts.filter(r=>r.category==="Beneficiaries").reduce((n,r)=>n+r.count,0):beneficiary?summary.records:null},
    {label:"Program years",value:counts?new Set(counts.map(r=>r.year)).size:summary.years,hint:"Source years"},
    {label:"Unrecorded",value:counts?counts.filter(r=>!r.workflow).reduce((n,r)=>n+r.count,0):null,hint:"Workflow status"},
  ];
  return <div ref={root} className="program-management tupad-management grid min-w-0 gap-3">
    <ProgramManagementHeader program="TUPAD" description="Tulong Panghanapbuhay sa Ating Disadvantaged/Displaced Workers (TUPAD)" directory={category} statistics={stats} href={view=>historical?`/programs/tupad/historical?directory=${view}`:`/programs/tupad/${view.toLowerCase()}`}/>
    {feedback&&<MotionSurface kind="micro"><p role="status" className="flex items-start gap-2 rounded-xl border border-success-foreground/15 bg-success p-3 text-sm text-success-foreground"><CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0"/>{feedback}</p></MotionSurface>}
    {directoryPage?<TupadDirectoryTable page={directoryPage} columns={columns} includeDirectory={historical} exportAllowed={exportAllowed&&!historical} addAction={addForm}/>:<RecordsTable presentation="directory" label={`TUPAD ${category.toLowerCase()} records`} records={records} columns={columns} getRowId={getId} searchValues={search}
      filters={[{label:"Application decision",allLabel:"All decisions",options:APPLICATION_DECISIONS.map(value=>({value,label:value})),value:row=>row.applicationDecision??""},{label:"Year",allLabel:"All years",options:[2026,2025,2024].map(year=>({value:String(year),label:String(year)})),value:row=>String(row.year)},
        {label:"Batch",allLabel:"All batches",options:TUPAD_SOURCE_BATCHES.map(batch=>({value:batch.id,label:batch.label})),value:row=>row.batchId},
        {label:"Workflow status",allLabel:"All workflow statuses",options:["Pending","Approved","Released","Completed"].map(status=>({value:status,label:status})),value:row=>row.workflowStatus??""}]}
      emptyTitle={`No ${category.toLowerCase()} records`} emptyDescription={beneficiary?"Approved participants will appear here. Historical classifications remain unchanged.":session.capabilities.create?"Use Add Participant to register an applicant for Pending Review.":"No applicant records are available."}/>}
    <aside aria-label="Live TUPAD data notice" className="program-notice"><ShieldCheck aria-hidden="true"/><span>{directoryPage?.total??records.length} {category.toLowerCase()} matched in the connected TUPAD database. {historical?"Historical Production records · Read only. Development applicants are saved separately.":"Historical source classifications are preserved. Manual applications use a separate approval workflow."}</span>{session.persistent&&!session.capabilities.writable&&<span>Read only · Write access unavailable.</span>}</aside>
    {!beneficiary&&trashPage&&<RecentlyDeletedApplicants data={trashPage}/>}
    {decision&&<TupadDecisionDialog key={`${decision.record.id}:${decision.action}`} record={decision.record} action={decision.action} onClose={()=>setDecision(null)} onCompleted={setFeedback} finalFocus={()=>root.current?.querySelector<HTMLElement>("h1")??null}/>}
  </div>;
}

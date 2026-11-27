"use client";
import {DirectoryExport} from "@/components/records/directory-export";
import "@/components/records/program-dropdown.css";
import {ProgramFilterSelect} from "@/components/records/program-query";
import Link from "next/link";
import {Popover,PopoverTrigger,PopoverContent} from "@/components/ui/popover";
import {SpesRecordDelete,SpesRecentlyDeleted} from "./trash-panel";
import {ApplicantApprovalSection} from "@/components/records/applicant-approval-section";
import {SpesApprovalButton} from "./approval-button";
import { useId, useRef, useState, useTransition, startTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarDays, Ellipsis, Eye, GraduationCap, Pencil, Plus, Search, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ProgramManagementHeader, RecordIdentity, UnrecordedApplicationDate } from "@/components/records/program-management";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { Table,TableBody,TableCell,TableHead,TableHeader,TableRow } from "@/components/ui/table";
import { recordDetailValue } from "@/lib/records/detail";
import { SPES_LIVE_VALUES,SPES_LIVE_FIELDS } from "./fields";
import { ConfirmationDialog } from "@/components/records/confirmation-dialog";
import { SPES_STATUSES } from "./demo-records";
import { createSpesApplication,editSpesApplication } from "./persistence/actions";
import type { SpesDirectoryPage } from "./persistence/live.server";

type Row=SpesDirectoryPage["rows"][number];
function SpesForm({record,allowed,icon=false}:{record?:Row;allowed:boolean;icon?:boolean}) {
  const router=useRouter(),submission=useRef<string|null>(null),running=useRef(false);
  const [draft,setDraft]=useState<Record<string,string>|null>(null),[open,setOpen]=useState(false);
  const fields=SPES_LIVE_FIELDS.filter(f=>!record?.sourceSha256||!["programYear","directory"].includes(f.name));
  const save=async(values:Record<string,string>)=>{
    if(running.current)throw new Error("Saving");running.current=true;
    const key=record?`spes-edit-${record.id}`:"spes-add";
    try{
      submission.current??=crypto.randomUUID();
      const result=record?await editSpesApplication({id:record.id,expectedVersion:record.version,values}):await createSpesApplication({submissionId:submission.current,values});
      if(!result.ok){toast.error(result.error==="duplicate"?"This submission was already saved. Refresh the directory.":result.error==="conflict"?"The record changed. Refresh before editing.":"The SPES record was not saved. Check permissions and try again.",{id:key});throw new Error("Not saved");}
      toast.success(record?"SPES applicant updated successfully.":"SPES applicant added successfully.",{id:key});submission.current=null;setDraft(null);setOpen(false);startTransition(()=>router.refresh());
    }catch(error){if(!(error instanceof Error)||error.message!=="Not saved")toast.error("The SPES record was not saved. Please try again.",{id:key});throw error;}
    finally{running.current=false;}
  };
  return <>{record&&icon&&allowed&&<DropdownMenu><DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More record actions"/>}><Ellipsis aria-hidden="true"/></DropdownMenuTrigger><DropdownMenuContent align="end" className="program-dropdown-panel glass-surface min-w-52 rounded-2xl border p-2 shadow-xl"><DropdownMenuItem onClick={()=>setOpen(true)}><Pencil aria-hidden="true"/>Edit record</DropdownMenuItem></DropdownMenuContent></DropdownMenu>}<RecordFormDialog hideTrigger={!!record&&icon} allowed={allowed} mode={record?"edit":"create"} title={record?"Edit SPES record":"Add SPES applicant"}
    triggerIcon={record?icon?<Ellipsis aria-hidden="true"/>:undefined:<Plus aria-hidden="true"/>} triggerLabel={record?"Edit record":"Add Applicant"} description="Save recorded SPES information to PostgreSQL. No allowance is calculated."
    fields={fields} schema={SPES_LIVE_VALUES} defaultValues={Object.fromEntries(SPES_LIVE_FIELDS.map(field=>[field.name,record?String(record[field.name as keyof Row]??""):field.name==="applicationStatus"?"Applied":field.name==="directory"?"Applicants":""]))}
    open={open} onOpenChange={next=>{if(!running.current&&!draft)setOpen(next);}} feedbackHandled confirmDiscard successMessage={false} closeOnSuccess={false}
    notice={<p className="mb-3 text-sm text-muted-foreground">Only recorded information is saved. Source year, directory and original spreadsheet data are preserved for imported records.</p>}
    confirmation={<ConfirmationDialog allowed={allowed} hideTrigger open={!!draft} onOpenChange={open=>{if(!open)setDraft(null);}} title={record?"Confirm SPES update":"Confirm SPES applicant"} triggerLabel="Confirm save" confirmLabel="Save record" pendingLabel="Saving..." description="Save the recorded information to the connected PostgreSQL database? No eligibility, allowance or status transition is inferred." successMessage={false} onConfirm={async()=>{if(draft)await save(draft);}}/>}
    onSave={async values=>{setDraft(values);return {ok:true};}}/></>;
}
function SpesDetails({row,icon=false,menu=false,capabilities}:{row:Row;icon?:boolean;menu?:boolean;capabilities?:SpesDirectoryPage["capabilities"]}) {
  return <RecordDetailDialog triggerLabel={`View ${row.studentName}`} trigger={icon?<Eye aria-hidden="true"/>:menu?"View Details":row.studentName} title="SPES record details" description="Recorded information from PostgreSQL." bottomContent={()=> <div className="grid gap-4">{capabilities?.approvalVisible&&row.directory==="Applicants"&&["Applied","Endorsed"].includes(row.applicationStatus??"")?<ApplicantApprovalSection description="Approval moves this student to Beneficiaries with Endorsed status. Student information and history are preserved."><SpesApprovalButton fullWidth id={row.id} version={row.version} name={row.studentName} visible allowed={Boolean(capabilities.approve)}/></ApplicantApprovalSection>:null}{capabilities&&<SpesRecordDelete row={row} capabilities={capabilities}/>}</div>}
    sections={[{title:"Student and application",fields:SPES_LIVE_FIELDS.map(field=>({label:field.label,value:row[field.name as keyof Row]==null?null:String(row[field.name as keyof Row])}))},{title:"Approval",fields:[{label:"Approved by",value:row.approvedBy},{label:"Approved at",value:row.approvedAt}]},{title:"Original source",fields:[{label:"File",value:row.sourceFile},{label:"Sheet",value:row.sourceSheet},{label:"Excel row",value:row.sourceRow},{label:"Original row number",value:row.sourceNumber},{label:"Review",value:row.needsReview?"Potential duplicate or repeat participation. Separate source record retained; no merge.":"No name-match flag"}]}]}/>;
}
export function LiveSpesWorkspace({page,counts}:{page:SpesDirectoryPage;counts?:readonly {directory:string;status:string|null;year:number|null;count:number}[]}) {
  const formId=useId(),router=useRouter(),pathname=usePathname(),[pending,startTransition]=useTransition();
  function filter(name:string,value:string){
    const form=document.getElementById(formId) as HTMLFormElement|null;if(!form)return;
    const params=new URLSearchParams();for(const [key,item] of new FormData(form))if(typeof item==="string"&&item)params.set(key,item);
    if(value)params.set(name,value);else params.delete(name);
    startTransition(()=>router.replace(`${pathname}?${params}`,{scroll:false}));
  }
  const statuses=SPES_STATUSES;
  const years=[...new Set([...(counts??[]).map(row=>row.year),page.query.year].filter((year):year is number=>year!=null))].sort((a,b)=>b-a);
  const href=(number:number)=>{const p=new URLSearchParams({search:page.query.search,sort:page.query.sort,direction:page.query.direction,page:String(number)});if(page.query.applicationStatus)p.set("applicationStatus",page.query.applicationStatus);if(page.query.year)p.set("year",String(page.query.year));return `?${p}`;};
  const statistics=[
    {label:"Applicants",hint:counts?"All program years":"Current selection",value:counts?counts.filter(r=>r.directory==="Applicants").reduce((n,r)=>n+r.count,0):page.directory==="Applicants"?page.total:null},
    {label:"Beneficiaries",hint:counts?"All program years":"Current selection",value:counts?counts.filter(r=>r.directory==="Beneficiaries").reduce((n,r)=>n+r.count,0):page.directory==="Beneficiaries"?page.total:null},
    {label:"Program years",value:counts?new Set(counts.map(r=>r.year).filter(year=>year!=null)).size:null,hint:"Source years"},
    {label:"Unrecorded",value:counts?counts.filter(r=>r.status==null).reduce((n,r)=>n+r.count,0):null,hint:"Program status"},
  ];
  return <div className="program-management grid min-w-0 gap-3">
    <ProgramManagementHeader program="SPES" description="Special Program for the Employment of Students (SPES)" directory={page.directory} statistics={statistics} href={view=>`/programs/spes/${view.toLowerCase()}`}/>
    <section aria-label="SPES records" className="min-w-0" aria-busy={pending}>
      <div className="program-toolbar">
        <form id={formId} className="program-filters program-filters--spes" method="get" onSubmit={event=>{event.preventDefault();const params=new URLSearchParams();for(const [key,value] of new FormData(event.currentTarget))if(typeof value==="string"&&value)params.set(key,value);startTransition(()=>router.replace(`${pathname}?${params}`,{scroll:false}));}}>
          <label className="program-filter program-search"><span className="sr-only">Search SPES records</span><Search aria-hidden="true"/><input type="search" name="search" key={page.query.search} placeholder={`Search SPES ${page.directory.toLowerCase()} (name, school, age, year…)`} defaultValue={page.query.search} maxLength={240}/></label>
          <label className="program-filter">Status<ProgramFilterSelect name="applicationStatus" aria-label="Status" value={String(page.query.applicationStatus??"")} onValueChange={value=>filter("applicationStatus",value)}><option value="">All statuses</option><option value="unrecorded">Not recorded</option>{statuses.map(status=><option key={status}>{status}</option>)}</ProgramFilterSelect></label>
          <label className="program-filter">Program Year<ProgramFilterSelect name="year" aria-label="Program Year" value={String(page.query.year??"")} onValueChange={value=>filter("year",value)}><option value="">All years</option>{years.map(year=><option key={year}>{year}</option>)}</ProgramFilterSelect></label>
          <label className="program-filter">Sort by<ProgramFilterSelect name="sort" aria-label="Sort by" value={String(page.query.sort??"")} onValueChange={value=>filter("sort",value)}>{[["createdAt","Date added"],["studentName","Student name"],["school","School"],["programYear","Program year"],["assignedEmployer","Employer"],["applicationStatus","Status"],["allowance","Allowance"]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</ProgramFilterSelect></label>
          <button type="submit" className="sr-only">Search SPES records</button>
        </form>
        <div className="program-add flex items-center gap-2"><DirectoryExport program="SPES" directory={page.directory} query={page.query} allowed={page.capabilities.export}/>{page.directory==="Applicants"&&<SpesForm allowed={page.capabilities.create}/>}</div>
      </div>
      <div className="program-secondary-toolbar"><p role="status">{pending?"Updating records…":`${page.total.toLocaleString()} matching records · Press Enter to search`}</p><label className="flex items-center gap-2">Order<ProgramFilterSelect form={formId} name="direction" aria-label="Order" value={String(page.query.direction??"")} onValueChange={value=>filter("direction",value)}><option value="desc">Descending</option><option value="asc">Ascending</option></ProgramFilterSelect></label></div>
      <div className="program-records"><Table><TableHeader><TableRow>{[page.directory==="Applicants"?"Student Applicant":"Student Beneficiary","School","Program Year","Status","Date Applied","Actions"].map(label=><TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader><TableBody>{page.rows.map(row=><TableRow key={row.id}>
        <TableCell><RecordIdentity name={row.studentName} identifier={row.id} gender={row.gender} age={row.age} metadata={row.needsReview?"Potential repeat · review":undefined}><SpesDetails capabilities={page.capabilities} row={row}/></RecordIdentity></TableCell>
        <TableCell><span className="program-school"><GraduationCap aria-hidden="true"/>{recordDetailValue(row.school)}</span>{row.assignedEmployer&&<p className="program-cell-note">Employer: {row.assignedEmployer}</p>}{row.allowance!=null&&<p className="program-cell-note">Allowance: {row.allowance}</p>}</TableCell>
        <TableCell><span className="program-year"><CalendarDays aria-hidden="true"/>{row.programYear??"Not recorded"}</span></TableCell>
        <TableCell><span className="program-status" data-status={row.applicationStatus??""}>{row.applicationStatus??"Not recorded"}</span></TableCell>
        <TableCell><UnrecordedApplicationDate/></TableCell>
        <TableCell><div className="program-row-actions"><span className="program-icon-action"><SpesDetails capabilities={page.capabilities} row={row} icon/></span><Popover><PopoverTrigger render={<Button variant="outline" size="icon" aria-label="Record actions"/>}><Ellipsis aria-hidden="true"/></PopoverTrigger><PopoverContent align="end" className="program-action-popover program-dropdown-panel glass-surface motion-popup grid w-72 max-w-[calc(100vw-2rem)] gap-2 rounded-2xl border p-3 shadow-xl [&_button]:w-full [&_button]:justify-start"><div className="program-action-heading">Record actions</div><SpesDetails capabilities={page.capabilities} row={row} menu/><SpesForm record={row} allowed={page.capabilities.update}/><SpesApprovalButton id={row.id} version={row.version} name={row.studentName} visible={page.capabilities.approvalVisible&&row.directory==="Applicants"&&["Applied","Endorsed"].includes(row.applicationStatus??"")} allowed={page.capabilities.approve&&row.directory==="Applicants"&&["Applied","Endorsed"].includes(row.applicationStatus??"")}/><SpesRecordDelete row={row} capabilities={page.capabilities}/></PopoverContent></Popover></div></TableCell>
      </TableRow>)}</TableBody></Table>{!page.rows.length&&<p className="p-5 text-sm text-muted-foreground">No SPES {page.directory.toLowerCase()} match this selection.</p>}
      <nav aria-label="SPES pagination" className="program-pagination"><span>{page.total?`${(page.page-1)*page.pageSize+1}–${Math.min(page.page*page.pageSize,page.total)} of ${page.total.toLocaleString()} records`:"No matching records"}</span><span className="flex items-center gap-4">{page.page>1&&<Link href={href(page.page-1)}>Previous</Link>}<span>Page {page.page} of {Math.max(1,Math.ceil(page.total/page.pageSize))}</span>{page.page*page.pageSize<page.total&&<Link href={href(page.page+1)}>Next</Link>}</span></nav></div>
    </section>
    {page.directory==="Applicants"&&(page.capabilities.archive||page.capabilities.restore)&&<SpesRecentlyDeleted rows={page.trash} canRestore={page.capabilities.restore} reference={page.reference}/>}
    <p className="program-notice"><ShieldCheck aria-hidden="true"/>Supabase PostgreSQL · {page.total} matching {page.directory.toLowerCase()}. Source lists are preserved; beneficiary classification does not establish deployment or completion.</p>
  </div>;
}

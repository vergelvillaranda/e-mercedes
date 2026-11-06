"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { Button } from "@/components/ui/button";
import { Table,TableBody,TableCell,TableHead,TableHeader,TableRow } from "@/components/ui/table";
import { recordDetailValue } from "@/lib/records/detail";
import { SPES_LIVE_VALUES,SPES_LIVE_FIELDS } from "./fields";
import { ConfirmationDialog } from "@/components/records/confirmation-dialog";
import { SPES_STATUSES } from "./demo-records";
import { SpesStatusBadge } from "./spes-status-badge";
import { createSpesApplication,editSpesApplication } from "./persistence/actions";
import type { SpesDirectoryPage } from "./persistence/live.server";

type Row=SpesDirectoryPage["rows"][number];
function SpesForm({record,allowed}:{record?:Row;allowed:boolean}) {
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
      toast.success(record?"SPES applicant updated successfully.":"SPES applicant added successfully.",{id:key});submission.current=null;setDraft(null);setOpen(false);router.refresh();
    }catch(error){if(!(error instanceof Error)||error.message!=="Not saved")toast.error("The SPES record was not saved. Please try again.",{id:key});throw error;}
    finally{running.current=false;}
  };
  return <RecordFormDialog allowed={allowed} mode={record?"edit":"create"} title={record?"Edit SPES record":"Add SPES applicant"}
    triggerLabel={record?"Edit record":"Add SPES applicant"} description="Save recorded SPES information to PostgreSQL. No allowance is calculated."
    fields={fields} schema={SPES_LIVE_VALUES} defaultValues={Object.fromEntries(SPES_LIVE_FIELDS.map(field=>[field.name,record?String(record[field.name as keyof Row]??""):field.name==="applicationStatus"?"Applied":field.name==="directory"?"Applicants":""]))}
    open={open} onOpenChange={next=>{if(!running.current&&!draft)setOpen(next);}} feedbackHandled confirmDiscard successMessage={false} closeOnSuccess={false}
    notice={<p className="mb-3 text-sm text-muted-foreground">Only recorded information is saved. Source year, directory and original spreadsheet data are preserved for imported records.</p>}
    confirmation={<ConfirmationDialog allowed={allowed} hideTrigger open={!!draft} onOpenChange={open=>{if(!open)setDraft(null);}} title={record?"Confirm SPES update":"Confirm SPES applicant"} triggerLabel="Confirm save" confirmLabel="Save record" description="Save the recorded information to the connected PostgreSQL database? No eligibility, allowance or status transition is inferred." successMessage={false} onConfirm={async()=>{if(draft)await save(draft);}}/>}
    onSave={async values=>{setDraft(values);return {ok:true};}}/>;
}
export function LiveSpesWorkspace({page}:{page:SpesDirectoryPage}) {
  const [search,setSearch]=useState(page.query.search);
  const statuses=SPES_STATUSES;
  const href=(number:number)=>{const p=new URLSearchParams({search:page.query.search,sort:page.query.sort,direction:page.query.direction,page:String(number)});if(page.query.applicationStatus)p.set("applicationStatus",page.query.applicationStatus);if(page.query.year)p.set("year",String(page.query.year));return `?${p}`;};
  return <div className="grid min-w-0 gap-5">
    <PageHeader title={`SPES ${page.directory}`} description="Recorded student applications and placements saved in PostgreSQL."/>
    <nav aria-label="SPES directory views" className="flex gap-4">{(["Applicants","Beneficiaries"] as const).map(directory=><Link key={directory} href={`/programs/spes/${directory.toLowerCase()}`} aria-current={directory===page.directory?"page":undefined} className="text-sm text-primary underline underline-offset-4">{directory}</Link>)}</nav>
    <p className="rounded-xl border bg-accent/50 p-3 text-sm">Supabase PostgreSQL · {page.total} matching {page.directory.toLowerCase()}. Directory classification follows the confirmed source list; it does not establish deployment or completion.</p>
    {page.directory==="Applicants"&&<div><SpesForm allowed={page.capabilities.create}/></div>}
    <form className="flex flex-wrap items-end gap-3" method="get">
      <label className="grid gap-1 text-sm">Search SPES records<input className="h-10 rounded-lg border bg-background px-3" name="search" value={search} onChange={e=>setSearch(e.target.value)} maxLength={240}/></label>
      <label className="grid gap-1 text-sm">Status<select className="h-10 rounded-lg border bg-background px-3" name="applicationStatus" defaultValue={page.query.applicationStatus??""}><option value="">All statuses</option><option value="unrecorded">Not recorded</option>{statuses.map(status=><option key={status}>{status}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Year<input name="year" defaultValue={page.query.year??""} inputMode="numeric" maxLength={4} className="h-10 w-24 rounded-lg border bg-background px-3"/></label>
      <label className="grid gap-1 text-sm">Sort by<select className="h-10 rounded-lg border bg-background px-3" name="sort" defaultValue={page.query.sort}>{[["createdAt","Date added"],["studentName","Student name"],["school","School"],["assignedEmployer","Employer"],["applicationStatus","Status"],["allowance","Allowance"]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Order<select className="h-10 rounded-lg border bg-background px-3" name="direction" defaultValue={page.query.direction}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
      <Button type="submit">Apply</Button>
    </form>
    <div className="glass-surface overflow-x-auto rounded-2xl border p-4"><Table><TableHeader><TableRow>{["Student name","School","Employer","Allowance","Status","Actions"].map(label=><TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader><TableBody>{page.rows.map(row=><TableRow key={row.id}>
      <TableCell><RecordDetailDialog triggerLabel={`View ${row.studentName}`} trigger={row.studentName} title="SPES record details" description="Recorded information from PostgreSQL."
        sections={[{title:"Student and application",fields:SPES_LIVE_FIELDS.map(field=>({label:field.label,value:row[field.name as keyof Row]==null?null:String(row[field.name as keyof Row])}))},{title:"Original source",fields:[{label:"File",value:row.sourceFile},{label:"Sheet",value:row.sourceSheet},{label:"Excel row",value:row.sourceRow},{label:"Original row number",value:row.sourceNumber},{label:"Review",value:row.needsReview?"Potential duplicate or repeat participation. Separate source record retained; no merge.":"No name-match flag"}]}]}/>{row.needsReview&&<p className="text-xs text-muted-foreground">Potential repeat · review</p>}<p className="text-xs text-muted-foreground">{row.programYear??"Year not recorded"}</p></TableCell>
      <TableCell>{recordDetailValue(row.school)}</TableCell><TableCell>{recordDetailValue(row.assignedEmployer)}</TableCell><TableCell>{recordDetailValue(row.allowance)}</TableCell><TableCell><SpesStatusBadge status={row.applicationStatus}/></TableCell><TableCell><SpesForm record={row} allowed={page.capabilities.update}/></TableCell>
    </TableRow>)}</TableBody></Table>{!page.rows.length&&<p className="p-5 text-sm text-muted-foreground">No SPES {page.directory.toLowerCase()} match this selection.</p>}</div>
    <nav aria-label="SPES pagination" className="flex items-center justify-end gap-4 text-sm">{page.page>1&&<Link href={href(page.page-1)}>Previous</Link>}<span>Page {page.page} of {Math.max(1,Math.ceil(page.total/page.pageSize))}</span>{page.page*page.pageSize<page.total&&<Link href={href(page.page+1)}>Next</Link>}</nav>
  </div>;
}

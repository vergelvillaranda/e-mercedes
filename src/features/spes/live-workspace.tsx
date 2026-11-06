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
import { SPES_FORM_SCHEMA,SPES_VALIDATION_MATRIX } from "./form-validation";
import { SPES_STATUSES } from "./demo-records";
import { SpesStatusBadge } from "./spes-status-badge";
import { createSpesApplication,editSpesApplication } from "./persistence/actions";
import type { SpesDirectoryPage } from "./persistence/live.server";

type Row=SpesDirectoryPage["rows"][number];
function SpesForm({record,allowed}:{record?:Row;allowed:boolean}) {
  const router=useRouter(),submission=useRef<string|null>(null),running=useRef(false);
  const fields=SPES_VALIDATION_MATRIX.map(field=>({...field,description:undefined}));
  return <RecordFormDialog allowed={allowed} mode={record?"edit":"create"} title={record?"Edit SPES record":"Add SPES applicant"}
    triggerLabel={record?"Edit record":"Add SPES applicant"} description="Save recorded SPES information to PostgreSQL. No allowance is calculated."
    fields={fields} schema={SPES_FORM_SCHEMA} defaultValues={Object.fromEntries(fields.map(field=>[field.name,record?String(record[field.name]??""):field.name==="applicationStatus"?"Applied":""]))}
    feedbackHandled confirmDiscard successMessage={false}
    onSave={async values=>{
      if(running.current)return {ok:false,reason:"pending"};running.current=true;
      const key=record?`spes-edit-${record.id}`:"spes-add";
      try {
        submission.current??=crypto.randomUUID();
        const result=record?await editSpesApplication({id:record.id,expectedVersion:record.version,values}):await createSpesApplication({submissionId:submission.current,values});
        if(!result.ok){toast.error(result.error==="duplicate"?"This submission was already saved. Refresh the directory.":result.error==="conflict"?"The record changed. Refresh before editing.":"The SPES record was not saved. Check permissions and try again.",{id:key});return {ok:false,reason:result.error};}
        toast.success(record?"SPES applicant updated successfully.":"SPES applicant added successfully.",{id:key});submission.current=null;router.refresh();return {ok:true};
      }catch{toast.error("The SPES record was not saved. Please try again.",{id:key});return {ok:false,reason:"unavailable"};}
      finally{running.current=false;}
    }}/>;
}
export function LiveSpesWorkspace({page}:{page:SpesDirectoryPage}) {
  const [search,setSearch]=useState(page.query.search);
  const statuses=page.directory==="Applicants"?SPES_STATUSES.slice(0,2):SPES_STATUSES.slice(2);
  const href=(number:number)=>{const p=new URLSearchParams({search:page.query.search,sort:page.query.sort,direction:page.query.direction,page:String(number)});if(page.query.applicationStatus)p.set("applicationStatus",page.query.applicationStatus);return `?${p}`;};
  return <div className="grid min-w-0 gap-5">
    <PageHeader title={`SPES ${page.directory}`} description="Recorded student applications and placements saved in PostgreSQL."/>
    <nav aria-label="SPES directory views" className="flex gap-4">{(["Applicants","Beneficiaries"] as const).map(directory=><Link key={directory} href={`/programs/spes/${directory.toLowerCase()}`} aria-current={directory===page.directory?"page":undefined} className="text-sm text-primary underline underline-offset-4">{directory}</Link>)}</nav>
    <p className="rounded-xl border bg-accent/50 p-3 text-sm">Connected staging database · {page.total} matching {page.directory.toLowerCase()}. Applied/Endorsed are applicants; Deployed/Completed are beneficiaries.</p>
    {page.directory==="Applicants"&&<div><SpesForm allowed={page.capabilities.create}/></div>}
    <form className="flex flex-wrap items-end gap-3" method="get">
      <label className="grid gap-1 text-sm">Search SPES records<input className="h-10 rounded-lg border bg-background px-3" name="search" value={search} onChange={e=>setSearch(e.target.value)} maxLength={240}/></label>
      <label className="grid gap-1 text-sm">Status<select className="h-10 rounded-lg border bg-background px-3" name="applicationStatus" defaultValue={page.query.applicationStatus??""}><option value="">All statuses</option>{statuses.map(status=><option key={status}>{status}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Sort by<select className="h-10 rounded-lg border bg-background px-3" name="sort" defaultValue={page.query.sort}>{[["createdAt","Date added"],["studentName","Student name"],["school","School"],["assignedEmployer","Employer"],["applicationStatus","Status"],["allowance","Allowance"]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Order<select className="h-10 rounded-lg border bg-background px-3" name="direction" defaultValue={page.query.direction}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
      <Button type="submit">Apply</Button>
    </form>
    <div className="glass-surface overflow-x-auto rounded-2xl border p-4"><Table><TableHeader><TableRow>{["Student name","School","Employer","Allowance","Status","Actions"].map(label=><TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader><TableBody>{page.rows.map(row=><TableRow key={row.id}>
      <TableCell><RecordDetailDialog triggerLabel={`View ${row.studentName}`} trigger={row.studentName} title="SPES record details" description="Recorded information from PostgreSQL."
        sections={[{title:"Student and application",fields:SPES_VALIDATION_MATRIX.map(field=>({label:field.label,value:row[field.name]}))}]}/></TableCell>
      <TableCell>{recordDetailValue(row.school)}</TableCell><TableCell>{recordDetailValue(row.assignedEmployer)}</TableCell><TableCell>{recordDetailValue(row.allowance)}</TableCell><TableCell><SpesStatusBadge status={row.applicationStatus}/></TableCell><TableCell><SpesForm record={row} allowed={page.capabilities.update}/></TableCell>
    </TableRow>)}</TableBody></Table>{!page.rows.length&&<p className="p-5 text-sm text-muted-foreground">No SPES {page.directory.toLowerCase()} match this selection.</p>}</div>
    <nav aria-label="SPES pagination" className="flex items-center justify-end gap-4 text-sm">{page.page>1&&<Link href={href(page.page-1)}>Previous</Link>}<span>Page {page.page} of {Math.max(1,Math.ceil(page.total/page.pageSize))}</span>{page.page*page.pageSize<page.total&&<Link href={href(page.page+1)}>Next</Link>}</nav>
  </div>;
}

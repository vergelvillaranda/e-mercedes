"use client";
import Link from "next/link";
import { useMemo } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { RecordsTable, type RecordColumn, type RecordFilter } from "@/components/records/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmationDialog } from "@/components/records/confirmation-dialog";
import { RecordDetailDialog } from "@/components/records/record-detail-dialog";
import { TupadImportDialog } from "./import-dialog";
import { useTupadPreview } from "./preview-session";
import { ImportedRecordDetail } from "./record-detail";
import { importedFullName } from "@/features/tupad/import/parse";
import type { ImportCategory, ImportedTupadRecord } from "@/features/tupad/import/model";

const getId=(row:ImportedTupadRecord)=>row.id;
const search=(row:ImportedTupadRecord)=>[importedFullName(row),row.fields.tupadId??"",row.fields.barangay??"",row.fields.municipality??"",String(row.year)];
export function TupadImportWorkspace({category}:{category:ImportCategory}){
  const session=useTupadPreview();
  const records=useMemo(()=>session.records.filter(row=>row.category===category),[session.records,category]);
  const batches=useMemo(()=>session.batches.filter(batch=>batch.category===category),[session.batches,category]);
  const columns=useMemo<RecordColumn<ImportedTupadRecord>[]>(()=>[
    {id:"name",label:"Name",value:importedFullName,render:row=><ImportedRecordDetail record={row} batch={batches.find(batch=>batch.id===row.batchId)}/>},
    {id:"tupadId",label:"TUPAD ID",value:row=>row.fields.tupadId??"",render:row=>row.fields.tupadId??"Not provided"},
    {id:"year",label:"Year",value:row=>String(row.year)},
    {id:"batch",label:"Batch / Group",value:row=>batches.find(batch=>batch.id===row.batchId)?.label??""},
    {id:"location",label:"Address",value:row=>[row.fields.street,row.fields.barangay,row.fields.municipality].filter(Boolean).join(", ")||"Not provided"},
    {id:"classification",label:"Participation",value:row=>row.participation,render:row=><StatusBadge status={row.participation} variant="info"/>},
    {id:"workflowStatus",label:"Workflow status",value:row=>row.workflowStatus??"",render:()=>"Not provided"},
    {id:"validation",label:"Validation",value:row=>row.validation,render:row=><StatusBadge status={row.validation} variant={row.validation==="warning"?"warning":"success"}/>},
  ],[batches]);
  const filters=useMemo<RecordFilter<ImportedTupadRecord>[]>(()=>[
    {label:"Year",options:[...new Set(batches.map(batch=>batch.year))].sort((a,b)=>b-a).map(year=>({value:String(year),label:String(year)})),value:row=>String(row.year)},
    {label:"Batch",options:batches.map(batch=>({value:batch.id,label:`${batch.label} · ${batch.sourceSheet.trim()}`})),value:row=>row.batchId},
  ],[batches]);
  if(!session.capabilities.view)return <p role="alert">TUPAD preview is not available for this account.</p>;
  return <div className="grid min-w-0 gap-5">
    <PageHeader title={`TUPAD ${category}`} description={category==="Beneficiaries"?"Review payroll and historical registry participation without inferring payment status.":"Review Didn't Work source entries separately from application workflow decisions."}/>
    <nav aria-label="TUPAD management views" className="flex flex-wrap gap-3 text-sm font-medium">
      <Link href="/programs/tupad/beneficiaries" aria-current={category==="Beneficiaries"?"page":undefined} className="min-h-11 rounded-lg border bg-card px-4 py-3 text-primary underline underline-offset-4">Beneficiaries</Link>
      <Link href="/programs/tupad/applicants" aria-current={category==="Applicants"?"page":undefined} className="min-h-11 rounded-lg border bg-card px-4 py-3 text-primary underline underline-offset-4">Applicants</Link>
      <Link href="/programs/tupad" className="min-h-11 rounded-lg border bg-card px-4 py-3 text-primary underline underline-offset-4">Fictional manual workspace</Link>
    </nav>
    <aside aria-label="Temporary import privacy notice" className="glass-surface rounded-xl border p-4 text-sm">
      <p className="font-semibold">Local-only import preview · Not saved to the database</p>
      <p className="mt-2">{records.length} {category.toLowerCase()} in the active temporary preview. This is not an operational office total.</p>
      <p className="mt-2">No upload, durable browser storage, live import, payroll calculation or automatic release decision. Source rows remain distinct. Leaving TUPAD, hiding this tab or reloading clears the preview. No real records are included by default.</p>
    </aside>
    <div className="flex flex-wrap items-start gap-3"><TupadImportDialog/>
      {session.records.length>0&&<ConfirmationDialog allowed triggerLabel="Clear temporary records" title="Clear all local TUPAD previews?" description="Clears both local views and batch mappings. Original workbooks and the hosted database are unchanged." confirmLabel="Clear temporary records" onConfirm={async()=>session.clear()}/>}
    </div>
    {!!batches.length&&<section aria-label="Batch provenance" className="glass-surface rounded-xl border p-4"><h2 className="mb-3 font-semibold">Source batches and administrative groups</h2><div className="flex flex-wrap gap-4">{batches.map(batch=><RecordDetailDialog key={batch.id} triggerLabel={`Batch provenance · ${batch.label} · ${batch.sourceSheet}`} trigger={batch.label} title={batch.label} description="Administrative grouping from an operator-selected workbook, not verified batch coverage or payment evidence."
      sections={[{title:"Batch provenance",fields:[{label:"Program year",value:batch.year},{label:"Source filename",value:batch.sourceFile},{label:"Original worksheet",value:batch.sourceSheet},{label:"Official batch number",value:batch.officialBatchNumber},{label:"Provenance",value:batch.provenance},{label:"Import classification",value:batch.category},{label:"Preview accepted records",value:batch.recordCount},{label:"Source validation",value:batch.validation},{label:"Preview generated (not database import)",value:batch.previewedAt},{label:"Database import timestamp",value:batch.importedAt}]}]}/>)}</div></section>}
    <RecordsTable label={`TUPAD ${category.toLowerCase()} local preview`} records={records} columns={columns} getRowId={getId} searchValues={search} filters={filters}
      emptyTitle={`No local ${category.toLowerCase()} preview`} emptyDescription="An authorized importer can select and review an approved workbook. Nothing is loaded from the hosted database."/>
  </div>;
}

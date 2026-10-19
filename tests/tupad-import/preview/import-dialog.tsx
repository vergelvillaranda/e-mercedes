"use client";
import { useRef, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ConfirmationDialog } from "@/components/records/confirmation-dialog";
import { RecordsTable, type RecordColumn } from "@/components/records/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { mayPreviewImport, type ImportedTupadRecord } from "@/features/tupad/import/model";
import { IMPORT_FIELD_LABELS, importedFullName } from "@/features/tupad/import/parse";
import { ImportedRecordDetail } from "./record-detail";
import { useTupadPreview } from "./preview-session";

const search=(row:ImportedTupadRecord)=>[importedFullName(row),row.sourceSheet,String(row.sourceRow),row.validation];
export function TupadImportDialog(){
  const session=useTupadPreview();const [open,setOpen]=useState(false),[confirmClose,setConfirmClose]=useState(false),[reviewed,setReviewed]=useState(false),[feedback,setFeedback]=useState("");
  const trigger=useRef<HTMLButtonElement>(null);
  if(!mayPreviewImport(session.capabilities))return null;
  const draft=session.draft;
  const columns:RecordColumn<ImportedTupadRecord>[]=[
    {id:"sourceRow",label:"Excel row",value:row=>String(row.sourceRow),render:row=>`${row.sourceSheet} · ${row.sourceRow}`},
    {id:"name",label:"Source record",value:importedFullName,render:row=><ImportedRecordDetail record={row} batch={draft?.batches.find(batch=>batch.id===row.batchId)}/>},
    {id:"category",label:"Classification",value:row=>row.category},
    {id:"validation",label:"Validation",value:row=>row.validation,render:row=><><StatusBadge status={row.validation} variant={row.validation==="rejected"?"danger":row.validation==="warning"?"warning":"success"}/><span className="mt-2 block text-xs">{row.issues.join(" ")}</span></>},
    {id:"duplicates",label:"Possible duplicates",value:row=>String(row.duplicateCandidates.length),render:row=>row.duplicateCandidates.length?"Review suggested — no merge":"None detected"},
  ];
  return <>
    <Dialog open={open} onOpenChange={next=>{if(!next&&(draft||session.busy)){setConfirmClose(true);return;}setOpen(next);if(!next)session.discard();}}>
      <DialogTrigger render={<Button ref={trigger} type="button"/>}><FileSpreadsheet aria-hidden="true"/>Import Excel · local preview</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-5xl" finalFocus={trigger}>
        <DialogHeader><DialogTitle>Review TUPAD Excel locally</DialogTitle><DialogDescription>Nothing is uploaded or saved. All preview records clear when the tab is hidden, reloaded, or you leave TUPAD. Keep the original workbook.</DialogDescription></DialogHeader>
        <p className="rounded-lg border bg-accent p-3 text-sm">Only the three approved .xlsx workbooks are supported (8 MB maximum). Formulas are never executed. Rejected rows cannot be accepted. Warning rows require explicit review.</p>
        <div className="grid gap-2"><Label htmlFor="tupad-workbook">Choose approved Excel workbook</Label><input id="tupad-workbook" type="file" accept=".xlsx" disabled={session.busy} className="min-h-11 max-w-full rounded-lg border border-input p-2 text-sm" onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value="";setReviewed(false);setFeedback("");if(file)void session.read(file);}}/></div>
        {session.busy&&<p role="status">Reading and validating workbook locally…</p>}
        {session.error&&<p role="alert" className="text-destructive">{session.error}</p>}
        {draft&&<div className="grid min-w-0 gap-4">
          <h3 className="font-semibold wrap-anywhere">{draft.sourceFile}</h3>
          <p role="status">{draft.records.filter(row=>row.category==="Beneficiaries").length} Beneficiaries · {draft.records.filter(row=>row.category==="Applicants").length} Applicants. {draft.records.filter(row=>row.validation==="valid").length} valid · {draft.records.filter(row=>row.validation==="warning").length} warning · {draft.records.filter(row=>row.validation==="rejected").length} rejected.</p>
          {draft.warnings.map(warning=><p key={warning} className="text-sm">{warning}</p>)}
          <details><summary className="cursor-pointer rounded-lg p-2 font-medium focus-visible:outline-2">Batches and original field mapping</summary><div className="grid gap-4 pt-3">{draft.batches.map(batch=><section key={batch.id} className="rounded-xl border p-3"><h4 className="font-semibold">{batch.label} · {batch.sourceSheet}</h4><p className="text-sm">{batch.provenance} · {batch.recordCount} source rows · Official batch: {batch.officialBatchNumber??"Not provided"}</p><ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2">{batch.mapping.map(item=><li key={item.field} className="wrap-anywhere">{item.column} · {item.sourceHeader} → {IMPORT_FIELD_LABELS[item.field]}</li>)}</ul></section>)}</div></details>
          <RecordsTable label="TUPAD import validation rows" records={draft.records} columns={columns} getRowId={row=>row.id} searchValues={search} filters={[{label:"Validation",options:["valid","warning","rejected"].map(value=>({value,label:value})),value:row=>row.validation},{label:"Classification",options:["Beneficiaries","Applicants"].map(value=>({value,label:value})),value:row=>row.category}]}/>
          <details><summary className="cursor-pointer rounded-lg p-2 font-medium">Excluded blank, template and total rows ({draft.excluded.length})</summary><RecordsTable label="Excluded source rows" records={draft.excluded} columns={[{id:"sheet",label:"Worksheet",value:row=>row.sheet},{id:"row",label:"Excel row",value:row=>String(row.row)},{id:"reason",label:"Exclusion reason",value:row=>row.reason}]} getRowId={row=>`${row.sheet}:${row.row}`} searchValues={row=>[row.sheet,row.reason,String(row.row)]}/></details>
          <label className="flex min-h-11 items-start gap-3 rounded-lg border p-3 text-sm"><input type="checkbox" checked={reviewed} onChange={event=>setReviewed(event.target.checked)} className="mt-1 size-4 shrink-0 accent-primary"/><span>I reviewed classifications, source mappings and warnings. Accept non-rejected rows into temporary memory only; do not save to a database.</span></label>
          <Button type="button" disabled={!reviewed||!draft.records.some(row=>row.validation!=="rejected")} onClick={()=>{if(reviewed&&session.accept()){setOpen(false);setReviewed(false);setFeedback("Reviewed rows added to temporary local preview only. Nothing was saved to the database.");}}}>Accept local-only preview</Button>
        </div>}
      </DialogContent>
    </Dialog>
    <ConfirmationDialog allowed title="Discard unaccepted workbook preview?" triggerLabel="Discard preview" hideTrigger open={confirmClose} onOpenChange={setConfirmClose} finalFocus={()=>open?false:trigger.current}
      description="Only temporary preview data will be cleared. The original workbook is unchanged." confirmLabel="Discard preview" onConfirm={async()=>{session.discard();setOpen(false);setReviewed(false);}}/>
    {feedback&&<p role="status" className="mt-3 text-sm text-primary">{feedback}</p>}
  </>;
}

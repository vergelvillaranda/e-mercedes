"use client";

import { useEffect,useId,useRef,useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { FeedbackState } from "@/components/feedback/feedback-state";
import { RecordsLoading } from "@/components/records/records-loading";
import { Table,TableBody,TableCaption,TableCell,TableHead,TableHeader,TableRow } from "@/components/ui/table";
import { TableSurface } from "@/components/tables/table-surface";
import { LmiViewer } from "@/features/dashboard/lmi-viewer";
import { REPORT_INPUT,REPORT_RESPONSE,type ReportInput,type ReportPreview,type ReportScope } from "./model";
import { toast } from "sonner";
import { notifyActionFailure } from "@/lib/action-feedback";

export function ReportsWorkspace({scope,currentMonth,liveTupad=false,tupadOnly=false}:{scope:ReportScope;currentMonth:string;liveTupad?:boolean;tupadOnly?:boolean}){
  const id=useId();
  const hasSpes=scope.programs.some(program=>program.program==="SPES");
  const [selection,setSelection]=useState<ReportInput>({type:"program-summary",program:scope.programs[0]?.program??"",period:"all",status:"all"});
  const key=JSON.stringify(selection),[outcome,setOutcome]=useState<{key:string;report?:ReportPreview;error?:string}|null>(null);
  const [pending,setPending]=useState<"preview"|"export"|null>(null),[feedback,setFeedback]=useState("");
  const requestRef=useRef<AbortController|null>(null),running=useRef(false),mounted=useRef(true);
  const returnFocus=useRef<HTMLButtonElement|null>(null);
  const generateButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;requestRef.current?.abort();};},[]);
  useEffect(()=>{if(pending!==null||!returnFocus.current)return;const target=returnFocus.current;returnFocus.current=null;if(target.isConnected&&!target.disabled)target.focus({preventScroll:true});else generateButton.current?.focus({preventScroll:true});},[pending]);
  const definition=scope.programs.find(item=>item.program===selection.program);
  const report=outcome?.key===key?outcome.report:undefined,error=outcome?.key===key?outcome.error:undefined;
  const special=selection.type==="lmi"||selection.type==="custom";
  function change(next:ReportInput){requestRef.current?.abort();setSelection(next);setFeedback("");}
  async function run(operation:"preview"|"export"){
    if(running.current||!REPORT_INPUT.safeParse(selection).success)return;
    returnFocus.current=document.activeElement instanceof HTMLButtonElement?document.activeElement:null;
    running.current=true;const controller=new AbortController();requestRef.current=controller;setPending(operation);setFeedback("");
    if(operation==="preview")setOutcome(null);
    try{
      const response=await fetch(`/reports/${operation}`,{method:"POST",mode:"same-origin",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify(selection),signal:controller.signal});
      if(!response.ok)throw new Error("REPORT_UNAVAILABLE");
      if(operation==="preview"){
        const parsed=REPORT_RESPONSE.safeParse(await response.json());
        if(!parsed.success||parsed.data.type!==selection.type||parsed.data.program!==selection.program||parsed.data.period!==selection.period||parsed.data.status!==selection.status)throw new Error("INVALID_REPORT_RESPONSE");
        if(!controller.signal.aborted)setOutcome({key,report:parsed.data});
      }else{
        const disposition=response.headers.get("Content-Disposition"),match=/^attachment; filename="(e-peso-(?:synthetic|tupad|spes|ofw)-[a-z0-9_-]+\.csv)"$/.exec(disposition??"");
        if(!match||response.headers.get("Content-Type")?.toLowerCase()!=="text/csv; charset=utf-8")throw new Error("INVALID_DOWNLOAD");
        const blob=await response.blob();if(blob.size>256*1024)throw new Error("INVALID_DOWNLOAD");
        if(!controller.signal.aborted){const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=match[1];document.body.appendChild(link);
          try{link.click();setFeedback(liveTupad&&(selection.program==="TUPAD"||selection.program==="SPES"||selection.program==="OFW")?`${selection.program} summary CSV downloaded. It contains record counts only.`:"Synthetic summary CSV downloaded. It contains status counts only, not individual records or financial fields.");toast.success(liveTupad&&(selection.program==="TUPAD"||selection.program==="SPES"||selection.program==="OFW")?`${selection.program} CSV download started`:"Synthetic CSV download started",{id:"report-export",description:"Status-count summary only. Your browser controls download completion."});}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),0);}}
      }
    }catch{if(!controller.signal.aborted){setOutcome({key,error:"The report could not be prepared. Your session, permissions, selection or the report service may be unavailable. No file was downloaded."});notifyActionFailure("unavailable","report-operation");}}
    finally{running.current=false;if(mounted.current)setPending(null);}
  }
  return <div className="space-y-5">
    <PageHeader title="Reports and Export" description={tupadOnly?(hasSpes?"Verified authorized program summaries and summary CSV exports.":"Verified TUPAD status summaries and summary CSV exports."):liveTupad?"TUPAD database summaries, other program demonstrations and recorded ARTA fields.":"Synthetic program summaries, recorded ARTA fields and the authorized LMI viewer foundation."}/>
    <aside aria-label="Reports demonstration notice" className="rounded-lg border border-primary/20 bg-accent p-4 text-sm text-accent-foreground">
      <p className="font-medium">{tupadOnly?(hasSpes?"Verified TUPAD and SPES summaries":"Verified live TUPAD summaries"):liveTupad?"TUPAD database summaries · Other modules are demonstrations":"Synthetic demonstration only · Not an official office report"}</p>
      <p className="mt-1">{tupadOnly?(hasSpes?"Reports count persisted source records, not unique people or proof of deployment, completion or payment.":"TUPAD reports count actual database records, not unique people or verified payments. Other programs and report types are unavailable in this release."):liveTupad?"TUPAD reports count actual database records. Other programs use fixed fictional fixtures. Counts are records, not unique people, verified payments or legal compliance.":"Previews use fixed fictional fixtures, not live records or in-memory edits from other workspaces. Counts describe records with recorded statuses, not unique people, verified payments, placements or legal compliance."}</p>
      <p className="mt-2">CSV exports contain status-count summaries only. Individual names, contacts, IDs, provenance, financial amounts and ARTA detail rows are excluded. Row-level and financial disclosure, official layouts, report retention and attribution policies require owner approval.</p>
    </aside>
    <form className="space-y-4" onSubmit={event=>{event.preventDefault();void run("preview");}}>
      <fieldset disabled={!!pending} className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <legend className="sr-only">Report selection</legend>
        <div className="grid gap-2"><label htmlFor={`${id}-type`} className="text-sm font-medium">Report type</label><select id={`${id}-type`} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={selection.type} onChange={event=>{
          const type=event.target.value as ReportInput["type"];change({type,program:type==="arta-recorded"?"ARTA":type==="lmi"||type==="custom"?"":scope.programs[0]?.program??"",period:"all",status:"all"});
        }}><option value="program-summary">Program summary</option>{scope.programs.some(item=>item.program==="ARTA")&&<option value="arta-recorded">ARTA recorded fields</option>}{!tupadOnly&&<><option value="lmi">LMI document</option><option value="custom">Custom report · pending definition</option></>}</select></div>
        {!special&&<><div className="grid gap-2"><label htmlFor={`${id}-program`} className="text-sm font-medium">Program</label><select id={`${id}-program`} disabled={selection.type==="arta-recorded"||!scope.programs.length} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={selection.program} onChange={event=>change({...selection,program:event.target.value as ReportInput["program"],status:"all"})}>
          {!scope.programs.length&&<option value="">No authorized program</option>}{scope.programs.map(item=><option key={item.program} value={item.program}>{item.label}</option>)}</select></div>
          <div className="grid gap-2"><label htmlFor={`${id}-period`} className="text-sm font-medium">Reporting period</label><select id={`${id}-period`} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={selection.period==="all"?"all":"month"} onChange={event=>change({...selection,period:event.target.value==="all"?"all":currentMonth})}><option value="all">{tupadOnly?"All available records":"All available demo records"}</option><option value="month" disabled={tupadOnly}>{tupadOnly?"Monthly reporting unavailable":"Selected calendar month"}</option></select>
            {selection.period!=="all"&&<><label htmlFor={`${id}-month`} className="text-sm">Calendar month</label><input id={`${id}-month`} className="h-11 min-w-0 rounded-md border border-input bg-background px-3 text-sm" type="month" min="0001-01" max="9999-12" value={selection.period} onChange={event=>change({...selection,period:event.target.value})}/></>}</div>
          <div className="grid gap-2"><label htmlFor={`${id}-status`} className="text-sm font-medium">Recorded status</label><select id={`${id}-status`} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={selection.status} onChange={event=>change({...selection,status:event.target.value})}><option value="all">All recorded statuses</option>{definition?.statuses.map(status=><option key={status} value={status}>{status}</option>)}</select></div></>}
      </fieldset>
      {!special&&<p className="type-helper">Period basis: {definition?.periodBasis??"Unavailable — no structured report-date field approved"}. A selected month filters this field only; missing dates are excluded and reported. Batch labels and free-text schedules are not parsed into dates.</p>}
      {!special&&!REPORT_INPUT.safeParse(selection).success&&<p role="alert" className="text-sm text-destructive">Choose a valid reporting month (YYYY-MM, years 0001–9999).</p>}
      {!scope.generate&&<p className="type-helper">Preview generation requires reports.generate. Existing reports.view access does not grant generation or export.</p>}
      {!special&&<div className="flex flex-wrap gap-2"><Button ref={generateButton} type="submit" disabled={!scope.generate||!definition||!!pending||!REPORT_INPUT.safeParse(selection).success}>{pending==="preview"?"Preparing preview…":"Generate preview"}</Button>
        <Button type="button" variant="outline" disabled={!scope.export||!report||report.state==="unavailable"||!!pending} onClick={()=>void run("export")}>{pending==="export"?"Preparing CSV…":"Download summary CSV"}</Button>
        <Button type="button" variant="outline" disabled title="An approved PDF layout is required">Report PDF export unavailable</Button></div>}
    </form>
    {!special&&!scope.programs.length&&<FeedbackState title="No authorized program reports" description="No program data or counts were retrieved."/>}
    {selection.type==="lmi"?<LmiViewer allowed={scope.lmi}/>:selection.type==="custom"?<FeedbackState title="Custom reports unavailable" description="Fields, calculations, output format and disclosure rules require owner approval."/>:pending==="preview"?<RecordsLoading label={liveTupad&&selection.program==="TUPAD"?"Preparing TUPAD report":"Preparing synthetic report"}/>:error?<div role="alert"><FeedbackState variant="error" title="Report unavailable" description={error} action={<Button variant="outline" onClick={()=>void run("preview")}>Try again</Button>}/></div>:report?<ReportPreviewPanel report={report}/>:definition&&<FeedbackState title="Choose and preview a report" description="No report rows or counts are downloaded until you generate a preview."/>}
    {pending==="export"&&<p role="status" className="type-helper">{liveTupad&&selection.program==="TUPAD"?"Preparing TUPAD summary CSV…":"Preparing synthetic summary CSV…"}</p>}{feedback&&<p role="status" className="text-sm text-primary">{feedback}</p>}
  </div>;
}

function ReportPreviewPanel({report}:{report:ReportPreview}){
  if(report.state==="unavailable")return <FeedbackState title="Report unavailable" description={report.reason}/>;
  return <section aria-label={report.source==="verified"?"Database report preview":"Synthetic report preview"} className="min-w-0 space-y-4">
    <h2 className="type-section-title">{report.reportName}</h2>
    <dl className="grid gap-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
      {[ ["Report type",report.type],["Period",report.period==="all"?(report.source==="verified"?"All available records":"All available demo records"):report.period],["Generated by",report.generatedBy],["Date generated (UTC)",report.generatedAt],["Period basis",report.periodBasis],["Recorded status filter",report.status] ].map(([label,value])=><div key={label} className="min-w-0 wrap-anywhere"><dt className="type-helper">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>)}
    </dl>
    <p role="status" className="text-sm">{report.total} {report.source==="verified"?"database":"fictional"} records in this selection. {report.excludedUndated} records excluded for missing dates.</p>
    {report.state==="empty"&&<FeedbackState title={report.source==="verified"?"No matching records":"No matching demonstration records"} description="This is a known empty selection, not an unavailable report."/>}
    <TableSurface label="Recorded status summary"><Table><TableCaption className="sr-only">{report.source==="verified"?"Database recorded-status counts":"Synthetic recorded-status counts"}</TableCaption><TableHeader><TableRow><TableHead scope="col">Recorded Status</TableHead><TableHead scope="col">Record Count</TableHead></TableRow></TableHeader><TableBody>{report.counts.map(row=><TableRow key={row.status}><TableCell>{row.status}</TableCell><TableCell>{row.count}</TableCell></TableRow>)}</TableBody></Table></TableSurface>
    {report.type==="arta-recorded"&&<><p className="rounded-md border p-3 text-sm text-muted-foreground">Recorded ARTA statuses only. No comparison of Target Processing Days and Actual Days is used to decide compliance. Official compliance methodology, work calendars, exclusions and statutory conclusions remain pending approval. CSV contains only the status summary above, not the detail rows.</p>
      <TableSurface label="ARTA recorded field preview; scroll horizontally"><Table><TableCaption className="sr-only">Synthetic ARTA recorded fields</TableCaption><TableHeader><TableRow>{["Service/Transaction","Target Processing Days","Actual Days","Reporting Month","Recorded Status"].map(label=><TableHead key={label} scope="col">{label}</TableHead>)}</TableRow></TableHeader><TableBody>{report.artaRows.map((row,index)=><TableRow key={index}>{[row.serviceTransaction,row.targetProcessingDays,row.actualDays,row.reportingMonth,row.status].map((value,index)=><TableCell key={index} className="max-w-72 whitespace-normal wrap-anywhere">{value??"Not provided"}</TableCell>)}</TableRow>)}</TableBody></Table></TableSurface></>}
  </section>;
}

"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { DebouncedSearch, useDebouncedValue } from "@/components/records/debounced-search";
import { RecordsLoading } from "@/components/records/records-loading";
import { FeedbackState } from "@/components/feedback/feedback-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SEARCH_INPUT, SEARCH_RESPONSE, type SearchModule, type SearchPage } from "./model";

export function SearchWorkspace({ modules, liveTupad=false, tupadOnly=false }: { modules: readonly SearchModule[]; liveTupad?:boolean; tupadOnly?:boolean }) {
  const hasSpes=modules.some(module=>module.program==="SPES");
  const [criteria,setCriteria]=useState({query:"",module:"all",page:1,pageSize:10});
  const debounced=useDebouncedValue(criteria.query), id=useId();
  const [attempt,setAttempt]=useState(0);
  const nextButton=useRef<HTMLButtonElement>(null),previousButton=useRef<HTMLButtonElement>(null),sizeSelect=useRef<HTMLSelectElement>(null);
  const returnFocus=useRef<"next"|"previous"|"size"|null>(null);
  const input=SEARCH_INPUT.safeParse({...criteria,query:debounced});
  const valid=input.success, query=input.success?input.data.query:"";
  const key=JSON.stringify([criteria.query,criteria.module,criteria.page,criteria.pageSize,attempt]);
  const [outcome,setOutcome]=useState<{key:string;data?:SearchPage;failed?:boolean;denied?:boolean}|null>(null);
  const pending=criteria.query!==debounced;
  useEffect(()=>{
    if(pending||!valid||!query||!modules.length)return;
    const controller=new AbortController();
    async function run(){
      try {
        const response=await fetch("/search/query",{method:"POST",mode:"same-origin",credentials:"same-origin",cache:"no-store",redirect:"error",
          headers:{"Content-Type":"application/json"},body:JSON.stringify({query,module:criteria.module,page:criteria.page,pageSize:criteria.pageSize}),signal:controller.signal});
        if(!response.ok){if(!controller.signal.aborted)setOutcome({key,failed:true,denied:response.status===401||response.status===403});return;}
        const parsed=SEARCH_RESPONSE.safeParse(await response.json());
        if(!parsed.success||parsed.data.page!==criteria.page||parsed.data.pageSize!==criteria.pageSize||
          parsed.data.results.some(row=>!modules.some(module=>module.program===row.module)||(criteria.module!=="all"&&row.module!==criteria.module)))throw new Error("INVALID_SEARCH_RESPONSE");
        if(!controller.signal.aborted)setOutcome({key,data:parsed.data});
      } catch { if(!controller.signal.aborted)setOutcome({key,failed:true}); }
    }
    void run();return()=>controller.abort();
  },[key,pending,valid,query,criteria.module,criteria.page,criteria.pageSize,modules]);
  const current=outcome?.key===key?outcome:null;
  const data=current?.data, loading=!!query&&valid&&!current&&!pending&&!!modules.length;
  const pageCount=data?Math.max(1,Math.ceil(data.total/data.pageSize)):1;
  useEffect(()=>{
    if(!current)return;
    const target=returnFocus.current;returnFocus.current=null;
    if(!target)return;
    const control=target==="size"?sizeSelect.current:target==="next"?nextButton.current:previousButton.current;
    if(control&&!control.disabled)control.focus({preventScroll:true});else sizeSelect.current?.focus({preventScroll:true});
  },[current]);
  return <div className="space-y-5">
    <PageHeader title={tupadOnly?(hasSpes?"Program Search":"TUPAD Search"):"Global Search / Search Reports"} description={tupadOnly?(hasSpes?"Search verified TUPAD and SPES records.":"Search verified live TUPAD records."):liveTupad?"Search TUPAD database records and demonstrations from other authorized programs.":"Find fictional records across your authorized programs."} />
    <aside aria-label="Search demonstration notice" className="rounded-lg border border-primary/20 bg-accent p-4 text-sm text-accent-foreground">
      <p className="font-medium">{tupadOnly?(hasSpes?"Verified TUPAD and SPES records":"Verified live TUPAD records"):liveTupad?"Live TUPAD · Other modules use demonstration records":"Synthetic search only · Not operational office records"}</p>
      <p className="mt-1">{tupadOnly?(hasSpes?"Only assigned, authorized programs are searched against PostgreSQL.":"Only authorized TUPAD records are searched. Other programs are unavailable in this release."):liveTupad?"TUPAD results come from Supabase. Other modules retain their demonstration sources. Only authorized modules are searched.":"Search covers fixed fictional module fixtures, not live Supabase data or temporary edits made in other workspaces. Only authorized modules are searched on the server."}</p>
      <p className="mt-2">Search matches recorded fields within your assigned programs. Results show minimized descriptions and link to permission-protected directories. No identity is inferred across programs.</p>
    </aside>
    {!modules.length?<FeedbackState title="No accessible modules" description="Your account has no program read scope available for search. No module records or counts were retrieved."/>:<>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <DebouncedSearch label={liveTupad?"Search authorized records":"Search authorized demonstration records"} value={criteria.query} onChange={query=>setCriteria(value=>({...value,query,page:1}))} pending={pending||loading}
          hint="Literal, case-insensitive search in authorized program fields. Search text is not added to the URL or saved."/>
        <div className="grid gap-2 sm:w-52"><label htmlFor={`${id}-module`} className="text-sm font-medium">Module</label>
          <select id={`${id}-module`} value={criteria.module} onChange={event=>setCriteria(value=>({...value,module:event.target.value,page:1}))} className="h-11 rounded-lg border border-input bg-background px-3 text-sm sm:h-9">
            <option value="all">{tupadOnly?(hasSpes?"All authorized programs":"All authorized TUPAD records"):"All authorized modules"}</option>{modules.map(module=><option key={module.program} value={module.program}>{module.label}</option>)}
          </select></div>
      </div>
      {!valid?<p role="alert" className="text-sm text-destructive">Use at most 200 characters without control characters.</p>:pending?<p role="status" className="type-helper">Updating search…</p>:!query?<FeedbackState title="Start a search" description="Enter a name, program description, date or status. Empty searches do not retrieve records."/>:loading?<RecordsLoading label="Searching authorized modules"/>:current?.failed?<div role="alert"><FeedbackState variant="error" title={current.denied?"Search access unavailable":"Search unavailable"}
        description={current.denied?"Your session or permissions no longer permit this search. Reload the page to verify access.":"No results or counts are shown. Please try again."}
        action={<Button variant="outline" onClick={()=>setAttempt(value=>value+1)}>Try again</Button>}/></div>:data&&<section aria-label="Authorized search results" className="min-w-0 space-y-4">
        <p role="status" aria-live="polite" aria-atomic="true" className="type-helper">{data.total?`${(data.page-1)*data.pageSize+1}–${Math.min(data.page*data.pageSize,data.total)} of ${data.total} ${liveTupad?"":"fictional "}results`:liveTupad?"No matching results":"No matching fictional results"}</p>
        {data.results.length?<ul className="divide-y rounded-lg border bg-card px-4">{data.results.map(row=><li key={row.key} className="min-w-0 space-y-2 py-4 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-2"><Badge variant="secondary">{row.label}</Badge><span className="text-xs text-muted-foreground">{row.status} · {liveTupad&&(row.module==="TUPAD"||row.module==="SPES")?"Supabase record":"Fictional record"}</span></div>
          <h2 className="text-base font-medium"><Link href={row.href} prefetch={false} className="text-primary underline underline-offset-4 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring" aria-label={`Open ${row.label} module for ${row.title}`}>{row.title}</Link></h2>
          <p className="text-sm text-muted-foreground">{row.summary||"No additional demonstration details provided."}</p>
        </li>)}</ul>:<FeedbackState title="No matching records" description="Try another term or an authorized module filter."/>}
        <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><label htmlFor={`${id}-size`} className="text-sm">Results per page</label>
          <select ref={sizeSelect} id={`${id}-size`} value={criteria.pageSize} onChange={event=>{returnFocus.current="size";setCriteria(value=>({...value,pageSize:Number(event.target.value),page:1}));}} className="h-10 rounded-md border border-input bg-background px-2 text-sm">{[10,20,50].map(size=><option key={size} value={size}>{size}</option>)}</select></div>
          <nav aria-label="Search results pagination" className="flex flex-wrap items-center gap-2"><Button ref={previousButton} variant="outline" disabled={criteria.page<=1} onClick={()=>{returnFocus.current="previous";setCriteria(value=>({...value,page:value.page-1}));}}>Previous</Button>
            <span className="text-sm tabular-nums">Page {data.page} of {pageCount}</span><Button ref={nextButton} variant="outline" disabled={criteria.page>=pageCount} onClick={()=>{returnFocus.current="next";setCriteria(value=>({...value,page:value.page+1}));}}>Next</Button></nav>
        </div>
      </section>}
    </>}
  </div>;
}

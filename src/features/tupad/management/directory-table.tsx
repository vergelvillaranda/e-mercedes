"use client";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { z } from "zod";
import type { TupadDirectoryPage } from "./live-records.server";
import type { tupadListQuery } from "./read-model";
import type { ManagedRecord } from "./model";
import { APPLICATION_DECISIONS } from "./model";
import { DebouncedSearch, useDebouncedValue } from "@/components/records/debounced-search";
import type { RecordColumn } from "@/components/records/data-table";
import { TableSurface } from "@/components/tables/table-surface";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";

type Query = z.infer<typeof tupadListQuery>;
const sortKeys: Record<string,Query["sort"]> = {name:"fullName",tupadId:"tupadId",year:"year",batch:"batch",workflow:"workflow",decision:"decision",days:"days",review:"review"};
export function TupadDirectoryTable({ page, columns, includeDirectory=false }: { page:TupadDirectoryPage; columns:readonly RecordColumn<ManagedRecord>[];includeDirectory?:boolean }) {
  const router=useRouter(),pathname=usePathname(),[pending,startTransition]=useTransition();
  const [search,setSearch]=useState(page.query.search),debounced=useDebouncedValue(search);
  const lastSearch=useRef(debounced);
  useEffect(()=>{
    const restore=()=>{const value=new URLSearchParams(window.location.search).get("search")??"";lastSearch.current=value;setSearch(value);};
    window.addEventListener("popstate",restore);return()=>window.removeEventListener("popstate",restore);
  },[]);
  function change(patch:Partial<Query>) {
    const next={...page.query,...patch};const params=new URLSearchParams();
    for(const [key,value] of Object.entries(next))if((key!=="directory"||includeDirectory)&&value!==undefined&&value!=="")params.set(key,String(value));
    startTransition(()=>router.replace(`${pathname}?${params}`,{scroll:false}));
  }
  const changeSearch=useEffectEvent((value:string)=>change({search:value,page:1}));
  useEffect(()=>{if(lastSearch.current!==debounced){lastSearch.current=debounced;changeSearch(debounced);}},[debounced]);
  const pages=Math.max(1,Math.ceil(page.total/page.query.pageSize));
  const filters=[
    {key:"decision",label:"Application decision",options:[...APPLICATION_DECISIONS.map(value=>({value,label:value})),{value:"unrecorded",label:"No recorded decision"}]},
    {key:"year",label:"Year",options:[...new Set(page.batches.map(batch=>batch.year))].map(year=>({value:String(year),label:String(year)}))},
    {key:"batchId",label:"Batch",options:page.batches.filter(batch=>!page.query.year||batch.year===page.query.year).map(batch=>({value:batch.id,label:batch.label}))},
    {key:"workflowStatus",label:"Workflow status",options:["Pending","Approved","Released","Completed"].map(value=>({value,label:value}))},
  ];
  return <section aria-label={`TUPAD ${page.query.directory.toLowerCase()} records`} aria-busy={pending} className="tupad-directory glass-surface grid min-w-0 gap-4 rounded-2xl border p-3 sm:p-5">
    <div className="records-toolbar records-toolbar--directory"><div className="records-directory-search"><DebouncedSearch label="Search TUPAD records" displayLabel="Search records" hint="Search recorded names, IDs, contact, address, batch, work amounts or source references." value={search} onChange={setSearch} pending={pending||search!==debounced}/></div>
      <div className="records-directory-filters grid">{filters.map(filter=><label key={filter.key} className="records-directory-filter grid min-w-0 gap-2 text-sm">{filter.label}<select aria-label={filter.label} className="h-10 w-full min-w-0 rounded-lg border bg-background px-3 text-sm" value={String(page.query[filter.key as keyof Query]??"")} onChange={event=>change({[filter.key]:filter.key==="year"?(event.target.value?Number(event.target.value):undefined):event.target.value||undefined,...(filter.key==="year"?{batchId:undefined}:{}),page:1})}>
        <option value="">All {filter.label.toLowerCase()}</option>{filter.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
      </select></label>)}</div>
    </div>
    <div className="flex items-center justify-between gap-2 border-t pt-3 text-sm"><p role="status">{pending?"Loading records…":`${page.total.toLocaleString()} results`}</p><Button variant="ghost" onClick={()=>{setSearch("");lastSearch.current="";change({search:"",year:undefined,batchId:undefined,decision:undefined,workflowStatus:undefined,page:1});}}>Clear Filters</Button></div>
    <TableSurface label="TUPAD records table; scroll horizontally for more columns" className="tupad-directory-table" footer={<div className="flex w-full flex-wrap items-center justify-between gap-3"><p className="type-helper">{page.total?`${(page.query.page-1)*page.query.pageSize+1}–${Math.min(page.query.page*page.query.pageSize,page.total)} of ${page.total}`:"No matching records"}</p><div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm">Rows per page<select aria-label="Rows per page" className="h-9 rounded-md border bg-background px-2" value={page.query.pageSize} onChange={event=>change({pageSize:Number(event.target.value) as Query["pageSize"],page:1})}>{[10,20,50].map(size=><option key={size}>{size}</option>)}</select></label><Button variant="outline" disabled={pending||page.query.page<=1} onClick={()=>change({page:page.query.page-1})}>Previous</Button><span className="text-sm">Page {page.query.page} of {pages}</span><Button variant="outline" disabled={pending||page.query.page>=pages} onClick={()=>change({page:page.query.page+1})}>Next</Button></div></div>}>
      <Table><TableHeader><TableRow>{columns.map(column=>{const sort=sortKeys[column.id],active=sort===page.query.sort,Icon=active?(page.query.direction==="asc"?ArrowUp:ArrowDown):ArrowUpDown;return <TableHead key={column.id} scope="col" aria-sort={!active?"none":page.query.direction==="asc"?"ascending":"descending"}>{sort?<Button variant="ghost" className="-ml-2" onClick={()=>change({sort,direction:active&&page.query.direction==="asc"?"desc":"asc",page:1})}>{column.label}<Icon aria-hidden="true" className="size-3.5"/></Button>:column.label}</TableHead>;})}</TableRow></TableHeader><TableBody>{page.records.map(record=><TableRow key={record.id}>{columns.map(column=><TableCell key={column.id} className="max-w-72 whitespace-normal break-words">{column.render?column.render(record):column.value(record)}</TableCell>)}</TableRow>)}</TableBody></Table>
      {!page.records.length&&<p className="p-6 text-sm text-muted-foreground">No matching records. Try clearing the filters.</p>}
    </TableSurface>
  </section>;
}

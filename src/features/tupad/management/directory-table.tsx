"use client";
import {ProgramFilterSelect} from "@/components/records/program-query";
import "@/components/records/program-dropdown.css";
import { useEffect, useEffectEvent, useRef, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import type { z } from "zod";
import type { TupadDirectoryPage } from "./live-records.server";
import type { tupadListQuery } from "./read-model";
import type { ManagedRecord } from "./model";
import { APPLICATION_DECISIONS } from "./model";
import { useDebouncedValue } from "@/components/records/debounced-search";
import type { RecordColumn } from "@/components/records/data-table";
import { TableSurface } from "@/components/tables/table-surface";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { DirectoryExport } from "@/components/records/directory-export";

type Query = z.infer<typeof tupadListQuery>;
const sortKeys: Record<string,Query["sort"]> = {name:"fullName",tupadId:"tupadId",year:"year",batch:"batch",workflow:"workflow",decision:"decision",days:"days",review:"review"};
export function TupadDirectoryTable({ page, columns, includeDirectory=false, exportAllowed=false, addAction }: { page:TupadDirectoryPage; columns:readonly RecordColumn<ManagedRecord>[];includeDirectory?:boolean;exportAllowed?:boolean;addAction?:ReactNode }) {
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
    {key:"decision",label:"Status",options:[...APPLICATION_DECISIONS.map(value=>({value,label:value})),{value:"unrecorded",label:"No recorded decision"}]},
    {key:"year",label:"Program Year",options:[...new Set(page.batches.map(batch=>batch.year))].map(year=>({value:String(year),label:String(year)}))},
    {key:"batchId",label:"Batch",options:page.batches.filter(batch=>!page.query.year||batch.year===page.query.year).map(batch=>({value:batch.id,label:batch.label}))},
    {key:"workflowStatus",label:"Workflow status",options:["Pending","Approved","Released","Completed"].map(value=>({value,label:value}))},
  ];
  return <section aria-label={`TUPAD ${page.query.directory.toLowerCase()} records`} aria-busy={pending} className="tupad-directory min-w-0">
    <div className="program-toolbar"><div className="program-filters program-filters--tupad">
      <label className="program-filter program-search"><span className="sr-only">Search TUPAD records</span><Search aria-hidden="true"/><input type="search" aria-label="Search TUPAD records" placeholder={`Search TUPAD ${page.query.directory.toLowerCase()} (name, barangay, year…)`} value={search} maxLength={120} onChange={event=>setSearch(event.target.value)}/></label>
      {filters.slice(0,3).map(filter=><label key={filter.key} className="program-filter">{filter.label}<ProgramFilterSelect aria-label={filter.key==="decision"?"Application decision":filter.label} value={String(page.query[filter.key as keyof Query]??"")} onValueChange={value=>change({[filter.key]:filter.key==="year"?(value?Number(value):undefined):value||undefined,...(filter.key==="year"?{batchId:undefined}:{}),page:1})}>
        <option value="">{filter.key==="decision"?"All decisions":filter.key==="year"?"All years":"All batches"}</option>{filter.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
      </ProgramFilterSelect></label>)}
      <label className="program-filter">Sort by<ProgramFilterSelect aria-label="Sort by" value={`${page.query.sort}:${page.query.direction}`} onValueChange={value=>{const [sort,direction]=value.split(":");change({sort:sort as Query["sort"],direction:direction as Query["direction"],page:1});}}>{Object.entries({createdAt:"Date added",fullName:"Name",tupadId:"Record ID",year:"Program year",batch:"Batch",workflow:"Workflow",decision:"Decision",days:"Workdays",review:"Review"}).flatMap(([value,label])=>(["asc","desc"] as const).map(direction=><option key={`${value}:${direction}`} value={`${value}:${direction}`}>{label} ({value==="createdAt"?(direction==="desc"?"newest":"oldest"):direction==="asc"?"ascending":"descending"})</option>))}</ProgramFilterSelect></label>
    </div>{(addAction||exportAllowed)&&<div className="program-add">{exportAllowed&&<DirectoryExport program="TUPAD" directory={page.query.directory} query={page.query} allowed={exportAllowed} endpoint={`/programs/tupad/${page.query.directory.toLowerCase()}/export`}/ >}{addAction}</div>}</div>
    <div className="program-secondary-toolbar"><p role="status">{pending||search!==debounced?"Updating records…":`${page.total.toLocaleString()} matching records`}</p><details><summary>Workflow filter</summary><div className="program-advanced"><label className="program-filter">Program workflow<ProgramFilterSelect aria-label="Workflow status" value={page.query.workflowStatus??""} onValueChange={value=>change({workflowStatus:value as Query["workflowStatus"]||undefined,page:1})}><option value="">All recorded statuses</option>{["Pending","Approved","Released","Completed"].map(value=><option key={value}>{value}</option>)}</ProgramFilterSelect></label></div></details><Button size="sm" variant="ghost" onClick={()=>{setSearch("");lastSearch.current="";change({search:"",year:undefined,batchId:undefined,decision:undefined,workflowStatus:undefined,page:1});}}>Clear filters</Button></div>
    <TableSurface label="TUPAD records table; scroll horizontally for more columns" className="program-records tupad-directory-table" footer={<div className="program-pagination w-full"><p className="type-helper">{page.total?`${(page.query.page-1)*page.query.pageSize+1}–${Math.min(page.query.page*page.query.pageSize,page.total)} of ${page.total}`:"No matching records"}</p><div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm">Rows per page<ProgramFilterSelect aria-label="Rows per page" className="h-9 rounded-md border bg-background px-2" value={page.query.pageSize} onValueChange={value=>change({pageSize:Number(value) as Query["pageSize"],page:1})}>{[10,20,50].map(size=><option key={size}>{size}</option>)}</ProgramFilterSelect></label><Button variant="outline" disabled={pending||page.query.page<=1} onClick={()=>change({page:page.query.page-1})}>Previous</Button><span className="text-sm">Page {page.query.page} of {pages}</span><Button variant="outline" disabled={pending||page.query.page>=pages} onClick={()=>change({page:page.query.page+1})}>Next</Button></div></div>}>
      <Table><TableHeader><TableRow>{columns.map(column=>{const sort=sortKeys[column.id],active=sort===page.query.sort,Icon=active?(page.query.direction==="asc"?ArrowUp:ArrowDown):ArrowUpDown;return <TableHead key={column.id} scope="col" aria-sort={!active?"none":page.query.direction==="asc"?"ascending":"descending"}>{sort?<Button variant="ghost" className="-ml-2 h-auto min-h-0 py-0 text-xs font-bold" onClick={()=>change({sort,direction:active&&page.query.direction==="asc"?"desc":"asc",page:1})}>{column.label}<Icon aria-hidden="true" className="size-3.5"/></Button>:column.label}</TableHead>;})}</TableRow></TableHeader><TableBody>{page.records.map(record=><TableRow key={record.id}>{columns.map(column=><TableCell key={column.id} className="whitespace-normal">{column.render?column.render(record):column.value(record)}</TableCell>)}</TableRow>)}</TableBody></Table>
      {!page.records.length&&<p className="p-6 text-sm text-muted-foreground">No matching records. Try clearing the filters.</p>}
    </TableSurface>
  </section>;
}

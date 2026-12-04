"use client";
import {useRef,useState} from "react";
import {Download,LoaderCircle,FileSpreadsheet,FileText} from "lucide-react";
import {toast} from "sonner";
import {Popover,PopoverContent,PopoverTrigger} from "@/components/ui/popover";
import {Button} from "@/components/ui/button";
export function DirectoryExport({program,directory,query,allowed,endpoint,label='Export'}:{program:'TUPAD'|'SPES'|'JOB_FAIRS'|'CHILD_LABOR'|'CALENDAR'|'CDSP';directory:string;query:object;allowed:boolean;endpoint?:string;label?:string}){
 const busy=useRef(false),[pending,setPending]=useState(false);
 if(!allowed)return null;
 async function download(format:'csv'|'xlsx'|'pdf'){
  if(busy.current)return;busy.current=true;setPending(true);const id='directory-export';
  try{const response=await fetch(endpoint??`/programs/${program.toLowerCase()}/${directory.toLowerCase()}/export`,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({format,query})});if(!response.ok)throw Error('Export failed');const disposition=response.headers.get('Content-Disposition')??'',match=/^attachment; filename="((?:(?:TUPAD|SPES|JOB_FAIRS|CHILD_LABOR|CALENDAR)_(?:Applicants|Beneficiaries|Records|Activities)|CDSP_Schedule)_\d{4}-\d{2}-\d{2}\.(?:csv|xlsx|pdf))"$/.exec(disposition);if(!match)throw Error('Invalid file');const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement('a');try{link.href=url;link.download=match[1];document.body.append(link);link.click();}finally{link.remove();URL.revokeObjectURL(url);}toast.success('Export prepared. Download started.',{id});}
  catch{toast.error('Export failed. Check permissions or narrow your filters and try again.',{id});}
  finally{busy.current=false;setPending(false);}
 }
 return <Popover><PopoverTrigger render={<Button variant="outline" disabled={pending}/>} >{pending?<LoaderCircle className="size-4 animate-spin"/>:<Download className="size-4"/>}{pending?'Exporting...':label}</PopoverTrigger><PopoverContent align="end" className="glass-surface motion-popup grid w-56 gap-2 rounded-2xl border p-3 shadow-xl"><p className="text-xs text-muted-foreground">All authorized filtered records</p>{(['csv','xlsx','pdf'] as const).map(format=><Button key={format} variant="ghost" disabled={pending} onClick={()=>void download(format)} className="justify-start"><>{format==='pdf'?<FileText className="size-4"/>:<FileSpreadsheet className="size-4"/>}{format==='csv'?'CSV (.csv)':format==='pdf'?'PDF (.pdf)':'Excel (.xlsx)'}</></Button>)}</PopoverContent></Popover>;
}

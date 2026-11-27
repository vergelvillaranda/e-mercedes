"use client";

import { Children, isValidElement, useEffect, useOptimistic, useRef, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MotionSurface } from "@/components/motion/surface";

/** Private results and permissions remain server checked; only URL state is optimistic. */
export function useProgramQuery<T extends object>(serverQuery:T, omit:readonly string[] = []) {
  const router=useRouter(),pathname=usePathname(),[pending,startTransition]=useTransition();
  const latest=useRef(serverQuery);
  useEffect(()=>{latest.current=serverQuery;},[serverQuery]);
  const [query,setQuery]=useOptimistic(serverQuery,(state:T,patch:Partial<T>)=>({...state,...patch}));
  function change(patch:Partial<T>) {
    const next={...latest.current,...patch};
    if(JSON.stringify(next)===JSON.stringify(latest.current))return;
    latest.current=next;
    const params=new URLSearchParams();
    for(const [key,value] of Object.entries(next))if(!omit.includes(key)&&value!==undefined&&value!=="")params.set(key,String(value));
    startTransition(()=>{setQuery(patch);router.replace(`${pathname}?${params}`,{scroll:false});});
  }
  return {query,pending,change,refresh:()=>startTransition(()=>router.refresh())};
}

/** Reuses Base UI keyboard navigation, typeahead, focus return and collision handling. */
export function ProgramFilterSelect({children,value,onValueChange,name,form,className,popupClassName,id,disabled,"aria-label":label}:{children:ReactNode;value:string|number;onValueChange:(value:string)=>void;name?:string;form?:string;className?:string;popupClassName?:string;id?:string;disabled?:boolean;"aria-label":string}) {
  const options=Children.toArray(children).flatMap(child=>isValidElement<{value?:string|number;children:ReactNode}>(child)?[{value:String(child.props.value??child.props.children),label:child.props.children}]:[]);
  return <Select value={String(value)} onValueChange={next=>{if(next!==null)onValueChange(next);}} name={name} form={form} items={options} disabled={disabled}>
    <SelectTrigger id={id} aria-label={label} className={`program-select-trigger ${className??""}`}><SelectValue/></SelectTrigger>
    <SelectContent align="start" alignItemWithTrigger={false} sideOffset={10} className={`program-filter-popup motion-popup glass-surface rounded-2xl border p-1.5 shadow-xl ${popupClassName??""}`}>
      <MotionSurface kind="popup">{options.map(option=><SelectItem className="rounded-lg px-3 py-2 text-xs data-highlighted:bg-accent data-selected:bg-accent/60" key={option.value} value={option.value}>{option.label}</SelectItem>)}</MotionSurface>
    </SelectContent>
  </Select>;
}

export function ProgramQueryProgress({pending}:{pending:boolean}) {
  return <div className="program-query-progress" aria-hidden="true">{pending&&<span/>}</div>;
}
export function ProgramQuerySpinner({pending}:{pending:boolean}) {
  return pending?<LoaderCircle aria-hidden="true" className="program-query-spinner size-4 animate-spin motion-reduce:animate-none"/>:null;
}

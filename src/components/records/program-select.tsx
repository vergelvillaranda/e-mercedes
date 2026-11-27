"use client";

import {useId, useState, type ComponentProps, type ReactNode, type Ref} from "react";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import "./program-dropdown.css";

type Props = Pick<ComponentProps<typeof SelectTrigger>, "id" | "aria-label" | "aria-invalid" | "aria-describedby" | "onBlur" | "disabled" | "className"> & {
  options: readonly {value:string; label:ReactNode}[];
  value?: string; defaultValue?: string; name?: string; form?: string;
  required?: boolean; inputRef?: Ref<HTMLButtonElement>;
  onValueChange: (value:string)=>void;
};

/** Same Base UI primitive as Job Fairs; keeps form values and focus on the visible trigger. */
export function ProgramSelect({options,value,defaultValue,name,form,required,inputRef,onValueChange,className,...trigger}:Props) {
  const [internal,setInternal]=useState(defaultValue??options[0]?.value??"");
  const generatedId=useId();
  return <Select value={value??internal} name={name} form={form} required={required} disabled={trigger.disabled} items={options}
    onValueChange={next=>{if(next!==null){setInternal(next);onValueChange(next);}}}>
    <SelectTrigger {...trigger} ref={inputRef} id={trigger.id??generatedId} className={`program-select-trigger program-polished-select ${className??""}`}><SelectValue/></SelectTrigger>
    <SelectContent align="start" alignItemWithTrigger={false} sideOffset={8} className="program-dropdown-panel program-filter-popup glass-surface rounded-2xl border p-1.5 shadow-xl">
      {options.map(option=><SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
    </SelectContent>
  </Select>;
}

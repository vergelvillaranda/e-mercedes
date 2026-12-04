"use client";
import {useRecordModalScope} from "./record-modal";

import { useEffect, useId, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {ProgramSelect} from "./program-select";
import { FormField } from "@/components/forms/form-field";
import { MotionSurface } from "@/components/motion/surface";
import { Check, ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import { notifyActionSuccess, notifyActionFailure } from "@/lib/action-feedback";
import { fieldStep, validFormFlow } from "@/lib/records/form-flow";
import type { RecordFormProps, RecordFormValues } from "./record-form-dialog";

export default function RecordForm({ schema, fields, defaultValues, onSave, sensitiveAction, mode,
  onPending, onSaved, onCancel, onDirty, confirmDiscard, submitLabel, feedback, feedbackHandled, presentation,
  steps, renderReview, stepNotice, notice,
}: RecordFormProps & { onPending: (pending: boolean) => void; onSaved: () => void; onCancel: () => void; onDirty: (dirty: boolean) => void }) {
  const recordModal=useRecordModalScope();
  const wizard=presentation==="wizard";
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // A cold chunk can arrive after the dialog's initial focus pass. Move
    // focus to its first field only while focus still belongs to this dialog.
    const form = formRef.current;
    if (!wizard && form?.closest('[role="dialog"]')?.contains(document.activeElement)) {
      form.querySelector<HTMLElement>("input, select, textarea, [role=combobox]")?.focus();
    }
  }, [wizard]);
  const { register, handleSubmit, trigger, control, getValues, setValue, setFocus,
    formState: { errors, isSubmitting, isDirty } } = useForm<RecordFormValues>({
    defaultValues, resolver: zodResolver(schema), shouldFocusError: true,
    shouldUnregister:false, mode: presentation ? "onTouched" : "onSubmit",
  });
  const [failed, setFailed] = useState<string | null>(null);
  const [step,setStep]=useState(0),[advancing,setAdvancing]=useState(false),[attempted,setAttempted]=useState(false);
  const running = useRef(false), advancingRef=useRef(false), previousStep=useRef(0);
  const heading=useRef<HTMLHeadingElement>(null),body=useRef<HTMLDivElement>(null),errorFocus=useRef<string|null>(null);
  const watched=useWatch({control,disabled:!wizard,defaultValue:defaultValues});
  const values=wizard?Object.fromEntries(fields.map(field=>[field.name,watched[field.name]??defaultValues[field.name]??""])):getValues();
  const id = useId();
  useEffect(() => { onDirty(isDirty); }, [isDirty, onDirty]);
  useEffect(() => {
    if(!wizard||previousStep.current===step)return;
    previousStep.current=step;body.current?.scrollTo({top:0,behavior:"instant"});
    if(errorFocus.current){setFocus(errorFocus.current);errorFocus.current=null;}else heading.current?.focus({preventScroll:true});
  },[step,wizard,setFocus]);
  useEffect(() => {
    if (!confirmDiscard || !isDirty) return;
    const preventLoss = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [confirmDiscard, isDirty]);
  if(wizard&&(!steps||!renderReview||!validFormFlow(fields.map(field=>field.name),steps)))throw new Error("FORM_FLOW_CONFIGURATION_INVALID");
  const lastStep=wizard&&step===steps!.length-1;
  const visibleFields=wizard?fields.filter(field=>steps![step].fields.includes(field.name)):fields;
  const sections = [...new Set(visibleFields.map(field => field.section ?? "Record details"))];
  const goBack=(index:number)=>{if(!isSubmitting&&!advancing&&index>=0&&index<step){setAttempted(false);setStep(index);}};
  async function advance(){
    if(!wizard||lastStep||advancingRef.current)return;
    advancingRef.current=true;setAdvancing(true);onPending(true);setAttempted(true);
    try{if(await trigger([...steps![step].fields],{shouldFocus:true})){setAttempted(false);setStep(value=>value+1);}}
    finally{advancingRef.current=false;setAdvancing(false);onPending(false);}
  }
  const renderedFields=sections.map(section => <fieldset key={section} disabled={isSubmitting} className={`grid min-w-0 gap-4 ${fields.some(field => field.section) ? "sm:grid-cols-2" : ""}`}>
    <legend className={section === "Record details" ? "sr-only" : "mb-4 w-full border-b pb-2 text-sm font-semibold text-primary"}>{section}</legend>
    {visibleFields.filter(field => (field.section ?? "Record details") === section).map((field) => {
      const registration=register(field.name);
      const options=field.dependsOn?field.options?.filter(option=>option.parentValue===values[field.dependsOn!]):field.options;
      return <FormField key={field.name} id={`${id}-${field.name}`} label={recordModal&&!field.required&&!/optional/i.test(field.label)?`${field.label} (optional)`:field.label}
        className={presentation?"content-start":undefined} reserveErrorSpace={wizard}
        description={field.description} required={field.required} error={typeof errors[field.name]?.message === "string" ? errors[field.name]?.message as string : undefined}>
        {(fieldControl) => field.type === "select" && (recordModal==="TUPAD"||recordModal==="SPES") ? <Controller control={control} name={field.name} render={({field:selectField})=><ProgramSelect {...fieldControl} name={selectField.name} value={selectField.value??""} inputRef={selectField.ref} onBlur={selectField.onBlur} disabled={isSubmitting} options={[...(field.dependsOn?[{value:"",label:field.placeholder??"Select an option"}]:[]),...(options??[])]} onValueChange={value=>{
          selectField.onChange(value);
          for(const dependent of fields.filter(item=>item.dependsOn===field.name)){
            if(!dependent.options?.some(option=>option.parentValue===value&&option.value===getValues(dependent.name)))
              setValue(dependent.name,"",{shouldDirty:true,shouldValidate:false});
          }
        }}/>} /> : field.type === "select" ? <select {...registration} {...fieldControl} onChange={event=>{
          void registration.onChange(event);
          for(const dependent of fields.filter(item=>item.dependsOn===field.name)){
            if(!dependent.options?.some(option=>option.parentValue===event.target.value&&option.value===getValues(dependent.name)))
              setValue(dependent.name,"",{shouldDirty:true,shouldValidate:false});
          }
        }} className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {field.dependsOn&&<option value="">{field.placeholder??"Select an option"}</option>}
          {options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select> : <Input {...registration} {...fieldControl} type={field.type ?? "text"} inputMode={field.inputMode} maxLength={field.maxLength} placeholder={field.placeholder}/>}
      </FormField>;
    })}
  </fieldset>);
  const errorFields=visibleFields.filter(field=>errors[field.name]);
  const fieldsBody=<>
    {wizard&&<div className="mb-5"><h3 ref={heading} tabIndex={-1} className="font-heading text-xl font-semibold outline-none">{steps![step].title}</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{steps![step].description}</p></div>}
    {wizard&&notice}
    {wizard&&attempted&&errorFields.length>0&&<div role="alert" className="record-wizard-error-summary"><p className="font-semibold">Check the highlighted information</p><ul>{errorFields.map(field=><li key={field.name}><button type="button" className="underline underline-offset-2" onClick={()=>setFocus(field.name)}>{field.label}: {String(errors[field.name]?.message??"Check this field.")}</button></li>)}</ul></div>}
    {wizard&&stepNotice?.(step)}
    {lastStep?renderReview!(values,goBack):<div className="grid gap-5">{renderedFields}</div>}
    {failed&&<p role="alert" className="mt-4 text-sm text-destructive">{failed}</p>}
  </>;
  return <form ref={formRef} noValidate onSubmit={async(event)=>{
    event.preventDefault();
    if(wizard&&!lastStep){await advance();return;}
    await handleSubmit(async (submitted) => {
      if (running.current) return;
      running.current = true;
      onPending(true); setFailed(null);
      try { const result = await onSave(submitted); if (result.ok) { if (feedback) notifyActionSuccess(feedback, mode, id); onSaved(); } else { setFailed(result.reason === "conflict" ? "This submission was already saved or changed. Close and reopen the form before trying again." : result.reason === "forbidden" || result.reason === "denied" ? "This operation is not permitted." : result.reason === "validation" ? "Check the date, school, and participants, then try again. (CDSP-VALIDATION)" : result.reason === "duplicate" ? "A duplicate record was detected. Refresh the schedule and check whether it was added before retrying. (CDSP-DUPLICATE)" : result.reason === "unavailable" ? "The save could not be confirmed. Refresh the schedule and check before retrying. (CDSP-UNAVAILABLE)" : "The record could not be saved. Please try again."); if(!feedbackHandled) notifyActionFailure(result.reason, id); } }
      catch { setFailed("The record could not be saved. Please try again."); if(!feedbackHandled) notifyActionFailure("unavailable", id); }
      finally { running.current = false; onPending(false); }
    },invalid=>{
      notifyActionFailure("validation",id);
      if(wizard){
        setAttempted(true);
        const first=fields.find(field=>invalid[field.name]);
        if(first){const index=fieldStep(steps!,first.name);if(index>=0){errorFocus.current=first.name;setStep(index);}}
      }
    })(event);
  }} className={wizard?"record-wizard-form flex min-h-0 flex-1 flex-col":"grid gap-5"} aria-busy={isSubmitting||advancing}>
    {wizard&&<div className="record-wizard-progress shrink-0">
      <div className="flex items-center justify-between gap-2 text-xs"><p role="status" aria-live="polite" aria-atomic="true">Step {step+1} of {steps!.length}<span className="sm:hidden"> · {steps![step].shortTitle}</span></p><span className="flex items-center gap-1 text-muted-foreground"><ShieldCheck aria-hidden="true" className="size-3.5"/>Temporary only</span></div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-primary/10 sm:hidden" role="progressbar" aria-label="Form progress" aria-valuemin={1} aria-valuemax={4} aria-valuenow={step+1} aria-valuetext={`Step ${step+1} of 4: ${steps![step].title}`}><div className="record-wizard-progress-fill h-full origin-left rounded-full bg-primary" style={{transform:`scaleX(${(step+1)/4})`}}/></div>
      <nav aria-label="Form steps" className="mt-3 hidden sm:block"><ol className="grid grid-cols-4 gap-2">{steps!.map((item,index)=><li key={item.id}><button type="button" className="record-wizard-step" disabled={index>step||isSubmitting||advancing} aria-current={index===step?"step":undefined} aria-label={`Step ${index+1}: ${item.title}`} onClick={()=>{if(!advancingRef.current)goBack(index);}}><span aria-hidden="true" className="record-wizard-step-number">{index<step?<Check className="size-3.5"/>:index+1}</span><span>{item.shortTitle}</span></button></li>)}</ol></nav>
    </div>}
    {wizard?<div ref={body} className="record-wizard-body min-h-0 flex-1 overflow-y-auto overscroll-contain"><MotionSurface key={step} kind="micro">{fieldsBody}</MotionSurface></div>:fieldsBody}
    <div className={wizard?"record-wizard-footer shrink-0": "record-form-actions sticky -bottom-4 z-10 flex flex-wrap items-center justify-end gap-2 border-t bg-card py-3"}>
      {mode === "edit" && !isSubmitting && sensitiveAction}
      <Button type="button" variant="outline" disabled={isSubmitting||advancing} onClick={onCancel}>Cancel</Button>
      {wizard&&step>0&&<Button type="button" variant="ghost" disabled={isSubmitting||advancing} onClick={()=>{if(!advancingRef.current)goBack(step-1);}}><ArrowLeft aria-hidden="true" className="size-4"/>Back</Button>}
      <Button type="submit" data-final-step-submit={lastStep||undefined} disabled={isSubmitting||advancing}>
        {isSubmitting?(wizard?"Working…":"Saving…"):advancing?"Checking…":wizard?(lastStep?"Review & Confirm":step===2?"Continue to review":"Continue"):submitLabel??"Save record"}
        {wizard&&!lastStep&&<ArrowRight aria-hidden="true" className="size-4"/>}
      </Button>
    </div>
  </form>;
}

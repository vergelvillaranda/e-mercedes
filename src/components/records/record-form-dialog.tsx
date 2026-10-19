"use client";

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/forms/form-field";
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription, DialogHeader } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription } from "@/components/ui/alert-dialog";
import { notifyActionSuccess, notifyActionFailure, type FeedbackContext } from "@/lib/action-feedback";
import { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { MotionSurface } from "@/components/motion/surface";
import { Check, ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import { fieldStep, validFormFlow, type RecordFormStep } from "@/lib/records/form-flow";

export type RecordFormValues = Record<string, string>;
export type RecordFormField = { name: string; label: string; description?: string;
  required?: boolean; type?: "text" | "email" | "tel" | "date" | "select"; maxLength?: number;
  section?: string; inputMode?: "numeric" | "decimal"; options?: readonly { value: string; label: string; parentValue?: string }[];
  dependsOn?: string; placeholder?: string };
type RecordFormProps = {
  allowed: boolean; mode: "create" | "edit"; title: string; description: string;
  triggerLabel: string; schema: z.ZodType<RecordFormValues, RecordFormValues>;
  fields: readonly RecordFormField[]; defaultValues: RecordFormValues;
  onSave: (values: RecordFormValues) => Promise<{ ok: boolean; reason?: string }>;
  sensitiveAction?: ReactNode;
  notice?: ReactNode; successMessage?: string | false; confirmDiscard?: boolean;
  feedback?: FeedbackContext;
  submitLabel?: string;
  open?: boolean; onOpenChange?: (open: boolean) => void; hideTrigger?: boolean;
  finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"];
  presentation?: "comfortable" | "wizard";
  triggerIcon?: ReactNode;
  contextIcon?: ReactNode;
  steps?: readonly RecordFormStep[];
  renderReview?: (values: RecordFormValues, editStep: (step:number)=>void) => ReactNode;
  stepNotice?: (step:number) => ReactNode;
  confirmation?: ReactNode;
  closeOnSuccess?: boolean;
};

/** Module-provided Zod schema and field contract, not a generic CRUD service.
 * Server handlers must repeat validation, permission and assignment checks.
 * No TUPAD requiredness or write rules are invented by this shared structure.
 */
export function RecordFormDialog(props: RecordFormProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = props.open ?? internalOpen;
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [discard, setDiscard] = useState(false);
  const dirty = useRef(false);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const wizard=props.presentation==="wizard";
  const Root=wizard?Sheet:Dialog, Trigger=wizard?SheetTrigger:DialogTrigger;
  const Content=wizard?SheetContent:DialogContent, Header=wizard?SheetHeader:DialogHeader;
  const Title=wizard?SheetTitle:DialogTitle, Description=wizard?SheetDescription:DialogDescription;
  function setOpen(next: boolean) { setInternalOpen(next); props.onOpenChange?.(next); }
  function requestOpen(next: boolean) {
    if (pending) return;
    if (!next && props.confirmDiscard && dirty.current) { setDiscard(true); return; }
    dirty.current = false; setOpen(next); setSaved(false);
  }
  if (!props.allowed) return null;
  return <>
    <Root open={open} onOpenChange={requestOpen}>
      {!props.hideTrigger && <Trigger render={<Button type="button" variant={props.mode === "edit" ? "outline" : "default"} />}>{props.triggerIcon}{props.triggerLabel}</Trigger>}
      <Content initialFocus={wizard?title:undefined} className={wizard?"tupad-create-drawer !w-full !max-w-[760px] gap-0 overflow-hidden p-0":`max-h-[90dvh] overflow-y-auto rounded-lg ${props.fields.some(field => field.section) ? "sm:max-w-2xl" : "sm:max-w-lg"} ${props.presentation === "comfortable" ? "tupad-entry-form" : ""}`} showCloseButton={!pending} finalFocus={props.finalFocus}>
        <Header className={wizard?"record-wizard-header shrink-0":""}><div className={wizard?"flex items-start gap-3":""}>{wizard&&<span aria-hidden="true" className="record-wizard-icon">{props.contextIcon??props.triggerIcon}</span>}<div className="min-w-0"><Title ref={title} tabIndex={wizard?-1:undefined}>{props.title}</Title><Description>{props.description}</Description></div></div></Header>
        {!wizard&&props.notice}
        {open && <RecordForm {...props} onDirty={value => { dirty.current = value; }} onPending={setPending} onSaved={() => { if(props.closeOnSuccess!==false){dirty.current = false; setOpen(false); setSaved(true);} }} onCancel={() => requestOpen(false)} />}
        {props.confirmation}
        <AlertDialog open={discard} onOpenChange={setDiscard}>
          <AlertDialogContent initialFocus={keepEditing}>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>Your temporary edits will be lost. Nothing has been saved to a database.</AlertDialogDescription>
            <Button ref={keepEditing} type="button" variant="outline" onClick={() => setDiscard(false)}>Keep editing</Button>
            <Button type="button" onClick={() => { dirty.current = false; setDiscard(false); setOpen(false); }}>Discard changes</Button>
          </AlertDialogContent>
        </AlertDialog>
      </Content>
    </Root>
    {saved && props.successMessage !== false && <p role="status" className="text-sm text-success-foreground">{props.successMessage ?? "Record saved successfully."}</p>}
  </>;
}

function RecordForm({ schema, fields, defaultValues, onSave, sensitiveAction, mode,
  onPending, onSaved, onCancel, onDirty, confirmDiscard, submitLabel, feedback, presentation,
  steps, renderReview, stepNotice, notice,
}: RecordFormProps & { onPending: (pending: boolean) => void; onSaved: () => void; onCancel: () => void; onDirty: (dirty: boolean) => void }) {
  const wizard=presentation==="wizard";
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
      return <FormField key={field.name} id={`${id}-${field.name}`} label={field.label}
        className={presentation?"content-start":undefined} reserveErrorSpace={wizard}
        description={field.description} required={field.required} error={typeof errors[field.name]?.message === "string" ? errors[field.name]?.message as string : undefined}>
        {(control) => field.type === "select" ? <select {...registration} {...control} onChange={event=>{
          void registration.onChange(event);
          for(const dependent of fields.filter(item=>item.dependsOn===field.name)){
            if(!dependent.options?.some(option=>option.parentValue===event.target.value&&option.value===getValues(dependent.name)))
              setValue(dependent.name,"",{shouldDirty:true,shouldValidate:false});
          }
        }} className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {field.dependsOn&&<option value="">{field.placeholder??"Select an option"}</option>}
          {options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select> : <Input {...registration} {...control} type={field.type ?? "text"} inputMode={field.inputMode} maxLength={field.maxLength} placeholder={field.placeholder}/>}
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
  return <form noValidate onSubmit={async(event)=>{
    event.preventDefault();
    if(wizard&&!lastStep){await advance();return;}
    await handleSubmit(async (submitted) => {
      if (running.current) return;
      running.current = true;
      onPending(true); setFailed(null);
      try { const result = await onSave(submitted); if (result.ok) { if (feedback) notifyActionSuccess(feedback, mode, id); onSaved(); } else { setFailed(result.reason === "conflict" ? "This submission was already saved or changed. Close and reopen the form before trying again." : result.reason === "forbidden" ? "This operation is not permitted." : "The record could not be saved. Please try again."); notifyActionFailure(result.reason, id); } }
      catch { setFailed("The record could not be saved. Please try again."); notifyActionFailure("unavailable", id); }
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

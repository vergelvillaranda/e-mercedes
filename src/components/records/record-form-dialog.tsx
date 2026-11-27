"use client";

import dynamic from "next/dynamic";
import {RecordModalHeading,RecordModalNotice,useRecordModalScope} from "./record-modal";
import { Fragment, useRef, useState, type ComponentProps, type ReactNode } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription, DialogHeader } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogHeader, AlertDialogFooter } from "@/components/ui/alert-dialog";
import type { FeedbackContext } from "@/lib/action-feedback";
import { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import type { RecordFormStep } from "@/lib/records/form-flow";

export type RecordFormValues = Record<string, string>;
export type RecordFormField = { name: string; label: string; description?: string;
  required?: boolean; type?: "text" | "email" | "tel" | "date" | "select"; maxLength?: number;
  section?: string; inputMode?: "numeric" | "decimal"; options?: readonly { value: string; label: string; parentValue?: string }[];
  dependsOn?: string; placeholder?: string };
export type RecordFormProps = {
  allowed: boolean; mode: "create" | "edit"; title: string; description: string;
  triggerLabel: string; schema: z.ZodType<RecordFormValues, RecordFormValues>;
  fields: readonly RecordFormField[]; defaultValues: RecordFormValues;
  onSave: (values: RecordFormValues) => Promise<{ ok: boolean; reason?: string }>;
  sensitiveAction?: ReactNode;
  notice?: ReactNode; successMessage?: string | false; confirmDiscard?: boolean;
  feedback?: FeedbackContext; feedbackHandled?: boolean;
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

const RecordForm = dynamic(() => import("./record-form-fields"), {
  loading: () => <p role="status" aria-busy="true" className="min-h-48 py-6 text-sm text-muted-foreground">Loading form…</p>,
});

/** Module-provided Zod schema and field contract, not a generic CRUD service.
 * Server handlers must repeat validation, permission and assignment checks.
 * No TUPAD requiredness or write rules are invented by this shared structure.
 */
export function RecordFormDialog(props: RecordFormProps) {
  const programModal=useRecordModalScope();
  const DiscardHeader=programModal?AlertDialogHeader:Fragment,DiscardFooter=programModal?AlertDialogFooter:Fragment;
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
      <Content data-record-form={wizard?"wizard":"form"} data-record-intent={props.mode} initialFocus={wizard?title:undefined} className={wizard?`tupad-create-drawer ${programModal?"":"!w-full !max-w-[760px]"} gap-0 overflow-hidden p-0`:`max-h-[90dvh] overflow-y-auto rounded-lg ${props.fields.some(field => field.section) ? "sm:max-w-2xl" : "sm:max-w-lg"} ${props.presentation === "comfortable" ? "tupad-entry-form" : ""}`} showCloseButton={!pending} finalFocus={props.finalFocus}>
        <Header className={wizard?"record-wizard-header shrink-0":""}>{wizard?<div className="flex items-start gap-3"><span aria-hidden="true" className="record-wizard-icon">{props.contextIcon??props.triggerIcon}</span><div className="min-w-0"><Title ref={title} tabIndex={-1}>{props.title}</Title><Description>{props.description}</Description></div></div>:programModal?<RecordModalHeading intent={props.mode}><Title ref={title}>{props.title}</Title><Description>{props.description}</Description></RecordModalHeading>:<div className=""><div className="min-w-0"><Title ref={title}>{props.title}</Title><Description>{props.description}</Description></div></div>}</Header>
        {!wizard&&<RecordModalNotice>{props.notice}</RecordModalNotice>}
        {open && <RecordForm {...props} onDirty={value => { dirty.current = value; }} onPending={setPending} onSaved={() => { if(props.closeOnSuccess!==false){dirty.current = false; setOpen(false); setSaved(true);} }} onCancel={() => requestOpen(false)} />}
        {props.confirmation}
        <AlertDialog open={discard} onOpenChange={setDiscard}>
          <AlertDialogContent data-record-intent="caution" initialFocus={keepEditing}><DiscardHeader><RecordModalHeading intent="caution">
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>Your temporary edits will be lost. Nothing has been saved to a database.</AlertDialogDescription></RecordModalHeading></DiscardHeader><DiscardFooter>
            <Button ref={keepEditing} type="button" variant="outline" onClick={() => setDiscard(false)}>Keep editing</Button>
            <Button data-record-confirm type="button" onClick={() => { dirty.current = false; setDiscard(false); setOpen(false); }}>Discard changes</Button></DiscardFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Content>
    </Root>
    {saved && props.successMessage !== false && <p role="status" className="text-sm text-success-foreground">{props.successMessage ?? "Record saved successfully."}</p>}
  </>;
}

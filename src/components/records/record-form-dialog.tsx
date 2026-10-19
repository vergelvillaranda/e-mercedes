"use client";

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/forms/form-field";
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription, DialogHeader } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription } from "@/components/ui/alert-dialog";
import { notifyActionSuccess, notifyActionFailure, type FeedbackContext } from "@/lib/action-feedback";

export type RecordFormValues = Record<string, string>;
export type RecordFormField = { name: string; label: string; description?: string;
  required?: boolean; type?: "text" | "email" | "tel" | "date" | "select"; maxLength?: number;
  section?: string; inputMode?: "numeric" | "decimal"; options?: readonly { value: string; label: string }[] };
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
  function setOpen(next: boolean) { setInternalOpen(next); props.onOpenChange?.(next); }
  function requestOpen(next: boolean) {
    if (pending) return;
    if (!next && props.confirmDiscard && dirty.current) { setDiscard(true); return; }
    dirty.current = false; setOpen(next); setSaved(false);
  }
  if (!props.allowed) return null;
  return <>
    <Dialog open={open} onOpenChange={requestOpen}>
      {!props.hideTrigger && <DialogTrigger render={<Button type="button" variant={props.mode === "edit" ? "outline" : "default"} />}>{props.triggerLabel}</DialogTrigger>}
      <DialogContent className={`max-h-[90dvh] overflow-y-auto rounded-lg ${props.fields.some(field => field.section) ? "sm:max-w-2xl" : "sm:max-w-lg"}`} showCloseButton={!pending} finalFocus={props.finalFocus}>
        <DialogHeader><DialogTitle>{props.title}</DialogTitle><DialogDescription>{props.description}</DialogDescription></DialogHeader>
        {props.notice}
        {open && <RecordForm {...props} onDirty={value => { dirty.current = value; }} onPending={setPending} onSaved={() => { dirty.current = false; setOpen(false); setSaved(true); }} onCancel={() => requestOpen(false)} />}
        <AlertDialog open={discard} onOpenChange={setDiscard}>
          <AlertDialogContent initialFocus={keepEditing}>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>Your temporary edits will be lost. Nothing has been saved to a database.</AlertDialogDescription>
            <Button ref={keepEditing} type="button" variant="outline" onClick={() => setDiscard(false)}>Keep editing</Button>
            <Button type="button" onClick={() => { dirty.current = false; setDiscard(false); setOpen(false); }}>Discard changes</Button>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
    {saved && props.successMessage !== false && <p role="status" className="text-sm text-success-foreground">{props.successMessage ?? "Record saved successfully."}</p>}
  </>;
}

function RecordForm({ schema, fields, defaultValues, onSave, sensitiveAction, mode,
  onPending, onSaved, onCancel, onDirty, confirmDiscard, submitLabel, feedback,
}: RecordFormProps & { onPending: (pending: boolean) => void; onSaved: () => void; onCancel: () => void; onDirty: (dirty: boolean) => void }) {
  const { register, handleSubmit, formState: { errors, isSubmitting, isDirty } } = useForm<RecordFormValues>({
    defaultValues, resolver: zodResolver(schema), shouldFocusError: true,
  });
  const [failed, setFailed] = useState<string | null>(null);
  const running = useRef(false);
  const id = useId();
  useEffect(() => { onDirty(isDirty); }, [isDirty, onDirty]);
  useEffect(() => {
    if (!confirmDiscard || !isDirty) return;
    const preventLoss = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [confirmDiscard, isDirty]);
  const sections = [...new Set(fields.map(field => field.section ?? "Record details"))];
  return <form noValidate onSubmit={async (event) => { await handleSubmit(async (values) => {
    if (running.current) return;
    running.current = true;
    onPending(true); setFailed(null);
    try { const result = await onSave(values); if (result.ok) { if (feedback) notifyActionSuccess(feedback, mode, id); onSaved(); } else { setFailed(result.reason === "conflict" ? "This submission was already saved or changed. Close and reopen the form before trying again." : result.reason === "forbidden" ? "This operation is not permitted." : "The record could not be saved. Please try again."); notifyActionFailure(result.reason, id); } }
    catch { setFailed("The record could not be saved. Please try again."); notifyActionFailure("unavailable", id); }
    finally { running.current = false; onPending(false); }
  }, () => notifyActionFailure("validation", id))(event); }} className="grid gap-5" aria-busy={isSubmitting}>
    {sections.map(section => <fieldset key={section} disabled={isSubmitting} className={`grid min-w-0 gap-4 ${fields.some(field => field.section) ? "sm:grid-cols-2" : ""}`}>
      <legend className={section === "Record details" ? "sr-only" : "mb-4 w-full border-b pb-2 text-sm font-semibold text-primary"}>{section}</legend>
      {fields.filter(field => (field.section ?? "Record details") === section).map((field) => <FormField key={field.name} id={`${id}-${field.name}`} label={field.label}
        description={field.description} required={field.required} error={typeof errors[field.name]?.message === "string" ? errors[field.name]?.message as string : undefined}>
        {(control) => field.type === "select" ? <select {...register(field.name)} {...control} className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">{field.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <Input {...register(field.name)} {...control} type={field.type ?? "text"} inputMode={field.inputMode} maxLength={field.maxLength} />}
      </FormField>)}
    </fieldset>)}
    {failed && <p role="alert" className="text-sm text-destructive">{failed}</p>}
    <div className="record-form-actions sticky -bottom-4 z-10 flex flex-wrap items-center justify-end gap-2 border-t bg-card py-3">
      {mode === "edit" && !isSubmitting && sensitiveAction}
      <Button type="button" variant="outline" disabled={isSubmitting} onClick={onCancel}>Cancel</Button>
      <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving…" : submitLabel ?? "Save record"}</Button>
    </div>
  </form>;
}

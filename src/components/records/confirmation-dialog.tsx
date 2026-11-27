"use client";

import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import {RecordModalHeading,type RecordModalIntent} from "./record-modal";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader,
  AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel,
} from "@/components/ui/alert-dialog";

/** No operation is defined here; each module owns its approved policy/service. */
export function ConfirmationDialog({ allowed, triggerLabel, title, description, confirmLabel,
  onConfirm, pendingLabel = "Working…", triggerVariant, triggerClassName, destructive = false, intent = "neutral", open: controlledOpen, onOpenChange, hideTrigger = false, finalFocus, successMessage = "Action completed.", children, confirmDisabled = false,
}: { allowed: boolean; triggerLabel: string; title: string; description: string;
  confirmLabel: string; pendingLabel?:string; triggerVariant?:ComponentProps<typeof Button>["variant"]; triggerClassName?:string; onConfirm: () => Promise<void>; destructive?: boolean; intent?:RecordModalIntent;
  open?: boolean; onOpenChange?: (open: boolean) => void; hideTrigger?: boolean;
  finalFocus?: ComponentProps<typeof AlertDialogContent>["finalFocus"]; successMessage?: string | false; children?:ReactNode; confirmDisabled?:boolean }) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [completed, setCompleted] = useState(false);
  const running = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  if (!allowed) return null;
  const modalIntent=destructive?"delete":intent;
  return <>
    <AlertDialog open={open} onOpenChange={(next) => {
      if (!running.current) { setOpen(next); setFailed(false); setCompleted(false); }
    }}>
      {!hideTrigger && <AlertDialogTrigger render={<Button type="button" className={triggerClassName} variant={triggerVariant??(destructive ? "destructive" : "outline")} />}>{triggerLabel}</AlertDialogTrigger>}
      <AlertDialogContent data-record-intent={modalIntent} className="rounded-lg" initialFocus={cancel} finalFocus={finalFocus}>
        <AlertDialogHeader><RecordModalHeading intent={modalIntent}><AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription></RecordModalHeading></AlertDialogHeader>
        {children}
        {failed && <p role="alert" className="text-sm text-destructive">The action could not be completed. Please try again.</p>}
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} disabled={pending}>Cancel</AlertDialogCancel>
          <Button data-record-confirm type="button" variant={destructive ? "destructive" : "default"} disabled={pending||confirmDisabled}
            onClick={async () => {
              if (running.current) return;
              running.current = true; setPending(true); setFailed(false);
              try { await onConfirm(); setOpen(false); setCompleted(true); }
              catch { setFailed(true); }
              finally { running.current = false; setPending(false); }
            }}>{pending&&<LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none"/>}{pending ? pendingLabel : confirmLabel}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    {completed && successMessage !== false && <p role="status" className="text-sm text-primary">{successMessage}</p>}
  </>;
}

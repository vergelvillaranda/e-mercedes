"use client";

import { useRef, useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader,
  AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel,
} from "@/components/ui/alert-dialog";

/** No operation is defined here; each module owns its approved policy/service. */
export function ConfirmationDialog({ allowed, triggerLabel, title, description, confirmLabel,
  onConfirm, destructive = false, open: controlledOpen, onOpenChange, hideTrigger = false, finalFocus, successMessage = "Action completed.",
}: { allowed: boolean; triggerLabel: string; title: string; description: string;
  confirmLabel: string; onConfirm: () => Promise<void>; destructive?: boolean;
  open?: boolean; onOpenChange?: (open: boolean) => void; hideTrigger?: boolean;
  finalFocus?: ComponentProps<typeof AlertDialogContent>["finalFocus"]; successMessage?: string | false }) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [completed, setCompleted] = useState(false);
  const running = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  if (!allowed) return null;
  return <>
    <AlertDialog open={open} onOpenChange={(next) => {
      if (!running.current) { setOpen(next); setFailed(false); setCompleted(false); }
    }}>
      {!hideTrigger && <AlertDialogTrigger render={<Button type="button" variant={destructive ? "destructive" : "outline"} />}>{triggerLabel}</AlertDialogTrigger>}
      <AlertDialogContent className="rounded-lg" initialFocus={cancel} finalFocus={finalFocus}>
        <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader>
        {failed && <p role="alert" className="text-sm text-destructive">The action could not be completed. Please try again.</p>}
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} disabled={pending}>Cancel</AlertDialogCancel>
          <Button type="button" variant={destructive ? "destructive" : "default"} disabled={pending}
            onClick={async () => {
              if (running.current) return;
              running.current = true; setPending(true); setFailed(false);
              try { await onConfirm(); setOpen(false); setCompleted(true); }
              catch { setFailed(true); }
              finally { running.current = false; setPending(false); }
            }}>{pending ? "Working…" : confirmLabel}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    {completed && successMessage !== false && <p role="status" className="text-sm text-primary">{successMessage}</p>}
  </>;
}

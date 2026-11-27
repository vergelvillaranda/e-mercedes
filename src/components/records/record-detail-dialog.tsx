"use client";
import "./program-dropdown.css";

import { useId, useRef, useState, type ReactNode } from "react";
import { Ellipsis, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FeedbackState } from "@/components/feedback/feedback-state";
import {
  Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogClose,
} from "@/components/ui/dialog";
import {RecordModalHeading,useRecordModalScope} from "./record-modal";
import { recordDetailValue } from "@/lib/records/detail";
import { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetClose } from "@/components/ui/sheet";
import { MotionSurface } from "@/components/motion/surface";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";

export type RecordDetailSection = {
  title: string;
  fields: readonly { label: string; value: string | number | null | undefined }[];
};

/** Read-only presentation of already-authorized fields. No record lookup,
 * network request or implicit permission check; the server owns disclosure.
 */
export function RecordDetailDialog({ triggerLabel, trigger, title, description,
  status, notice, sections, unavailable = false, presentation = "dialog", actionMenu = false, footerActions, bottomContent, onOpenChange,
}: {
  triggerLabel: string; trigger?: ReactNode; title: string; description: string;
  status?: ReactNode; notice?: ReactNode; sections: readonly RecordDetailSection[];
  unavailable?: boolean;
  onOpenChange?: (open:boolean)=>void;
  presentation?: "dialog" | "drawer";
  actionMenu?: boolean;
  footerActions?: (close:()=>void)=>ReactNode;
  bottomContent?: (close:()=>void)=>ReactNode;
}) {
  const recordModal=useRecordModalScope();
  const id = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const Root = presentation === "drawer" ? Sheet : Dialog;
  const Trigger = presentation === "drawer" ? SheetTrigger : DialogTrigger;
  const Content = presentation === "drawer" ? SheetContent : DialogContent;
  const Header = presentation === "drawer" ? SheetHeader : DialogHeader;
  const Title = presentation === "drawer" ? SheetTitle : DialogTitle;
  const Description = presentation === "drawer" ? SheetDescription : DialogDescription;
  const Close = presentation === "drawer" ? SheetClose : DialogClose;
  return <Root open={open} onOpenChange={value=>{setOpen(value);onOpenChange?.(value);}}>
    {/* Remove the menu portal on handoff: its outgoing desktop anchor must not
        widen the page if the viewport changes while the drawer closes. */}
    {actionMenu ? <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}><DropdownMenuTrigger render={<Button ref={menuRef} type="button" variant="ghost" size="icon" aria-label={triggerLabel}/>}><Ellipsis aria-hidden="true" className="size-4"/></DropdownMenuTrigger>{menuOpen && <DropdownMenuContent align="end" className={recordModal==="TUPAD"||recordModal==="SPES"?"program-dropdown-panel glass-surface min-w-52 rounded-2xl border p-2 shadow-xl":undefined}><DropdownMenuItem onClick={()=>{setMenuOpen(false);setOpen(true);onOpenChange?.(true);}}><Eye aria-hidden="true" className="size-4"/>View details</DropdownMenuItem></DropdownMenuContent>}</DropdownMenu> : <Trigger render={<Button ref={triggerRef} type="button" variant="link" aria-label={triggerLabel}
      className="h-auto max-w-full justify-start p-0 text-left leading-relaxed whitespace-normal underline underline-offset-4" />}>
      {trigger ?? "View details"}
    </Trigger>}
    <Content data-record-intent="details" initialFocus={titleRef} finalFocus={actionMenu ? menuRef : triggerRef} className={presentation === "drawer" ? `tupad-detail-drawer ${recordModal?"":"!w-full !max-w-xl"} gap-0 overflow-hidden p-0` : "max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-lg p-0 sm:max-w-2xl"}>
      <Header className="shrink-0 border-b p-4 pr-12 sm:p-5 sm:pr-12">
        <RecordModalHeading intent="details"><Title ref={titleRef} tabIndex={-1}>{title}</Title>
        {status && <div>{status}</div>}
        <Description>{description}</Description></RecordModalHeading>
      </Header>
      <div role="region" aria-label="Record detail fields" tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
        {notice}
        {unavailable ? <FeedbackState title="Record unavailable"
          description="This demonstration record was not found. Return to the table and select an available record." /> :
          <MotionSurface kind="popup" className="grid gap-6">{sections.map((section, index) =>
            <section key={section.title} aria-labelledby={`${id}-section-${index}`}>
              <h3 id={`${id}-section-${index}`} className="type-card-title mb-3">{section.title}</h3>
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                {section.fields.map((field) => <div key={field.label} className="min-w-0">
                  <dt className="type-helper">{field.label}</dt>
                  <dd className="mt-1 text-sm font-medium whitespace-pre-wrap wrap-anywhere">{recordDetailValue(field.value)}</dd>
                </div>)}
              </dl>
            </section>)}</MotionSurface>}
        {!unavailable && bottomContent?.(()=>setOpen(false))}
      </div>
      <div className="record-modal-footer flex shrink-0 flex-wrap justify-end gap-2 border-t bg-card p-4">
        {!unavailable&&footerActions?.(()=>setOpen(false))}
        <Close render={<Button type="button" variant="outline" />}>Back to records</Close>
      </div>
    </Content>
  </Root>;
}

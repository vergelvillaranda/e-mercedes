"use client";

import { useId, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { FeedbackState } from "@/components/feedback/feedback-state";
import {
  Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogClose,
} from "@/components/ui/dialog";
import { recordDetailValue } from "@/lib/records/detail";

export type RecordDetailSection = {
  title: string;
  fields: readonly { label: string; value: string | number | null | undefined }[];
};

/** Read-only presentation of already-authorized fields. No record lookup,
 * network request or implicit permission check; the server owns disclosure.
 */
export function RecordDetailDialog({ triggerLabel, trigger, title, description,
  status, notice, sections, unavailable = false,
}: {
  triggerLabel: string; trigger?: ReactNode; title: string; description: string;
  status?: ReactNode; notice?: ReactNode; sections: readonly RecordDetailSection[];
  unavailable?: boolean;
}) {
  const id = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  return <Dialog>
    <DialogTrigger render={<Button type="button" variant="link" aria-label={triggerLabel}
      className="h-auto max-w-full justify-start p-0 text-left leading-relaxed whitespace-normal underline underline-offset-4" />}>
      {trigger ?? "View details"}
    </DialogTrigger>
    <DialogContent initialFocus={titleRef} className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-lg p-0 sm:max-w-2xl">
      <DialogHeader className="border-b p-4 pr-12 sm:p-5 sm:pr-12">
        <DialogTitle ref={titleRef} tabIndex={-1}>{title}</DialogTitle>
        {status && <div>{status}</div>}
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <div role="region" aria-label="Record detail fields" tabIndex={0}
        className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5">
        {notice}
        {unavailable ? <FeedbackState title="Record unavailable"
          description="This demonstration record was not found. Return to the table and select an available record." /> :
          <div className="grid gap-6">{sections.map((section, index) =>
            <section key={section.title} aria-labelledby={`${id}-section-${index}`}>
              <h3 id={`${id}-section-${index}`} className="type-card-title mb-3">{section.title}</h3>
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                {section.fields.map((field) => <div key={field.label} className="min-w-0">
                  <dt className="type-helper">{field.label}</dt>
                  <dd className="mt-1 text-sm font-medium whitespace-pre-wrap wrap-anywhere">{recordDetailValue(field.value)}</dd>
                </div>)}
              </dl>
            </section>)}</div>}
      </div>
      <div className="flex justify-end border-t bg-card p-4">
        <DialogClose render={<Button type="button" variant="outline" />}>Back to records</DialogClose>
      </div>
    </DialogContent>
  </Dialog>;
}

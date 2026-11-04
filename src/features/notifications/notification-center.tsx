"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Check, CheckCheck, Inbox } from "lucide-react";
import { MotionSurface } from "@/components/motion/surface";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverTrigger, PopoverContent, PopoverTitle, PopoverDescription } from "@/components/ui/popover";
import { toast } from "sonner";
import { markTupadNotificationsRead } from "./actions";
import { NOTIFICATION_PAYLOAD, notificationPresentation, notificationAge, type ActivityNotification } from "./model";

export function NotificationCenter({ entries = [], reference, allowedHrefs, live = false }: {
  entries?: readonly ActivityNotification[]; reference: string; allowedHrefs: readonly string[]; live?: boolean;
}) {
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());
  const title = useRef<HTMLHeadingElement>(null);
  const visible = entries.flatMap(entry => {
    const parsed = NOTIFICATION_PAYLOAD.safeParse(entry);
    return parsed.success && allowedHrefs.includes(notificationPresentation(parsed.data).href.split("#")[0]) ? [parsed.data] : [];
  });
  const persistent=live||entries.some(item=>item.source==="database");
  const seen=useRef<Set<string>|null>(null);
  useEffect(()=>{
    const live=entries.filter(item=>item.source==="database");
    if(seen.current)for(const item of live)if(!seen.current.has(item.id)&&item.event==="permanently_deleted")toast.success("Applicant permanently deleted.",{id:`tupad-purge-${item.id}`});
    seen.current=new Set(entries.map(item=>item.id));
  },[entries]);
  const [pending,setPending]=useState(false);
  const running=useRef(false);
  const unread = visible.filter(item => item.unread && !read.has(item.id)).length;
  const markRead = async (ids: string[]) => {
    if(running.current)return;
    const liveIds=visible.filter(item=>item.source==="database"&&ids.includes(item.id)).map(item=>item.id);
    running.current=true;setPending(true);
    try {
      if(liveIds.length&&!(await markTupadNotificationsRead(liveIds)).ok){toast.error("Notifications could not be marked as read.",{id:"tupad-notification-read"});return;}
      setRead(previous=>new Set([...previous,...ids]));
    }catch{toast.error("Notifications could not be marked as read.",{id:"tupad-notification-read"});}
    finally{running.current=false;setPending(false);}
  };
  return <Popover>
    <PopoverTrigger render={<Button variant="ghost" size="icon" aria-label={`Notifications, ${unread} unread ${persistent?"activities":"demonstration activities"}`} className="relative" />}>
      <Bell className="size-[18px]" aria-hidden="true" />
      {unread > 0 && <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">{unread}</span>}
    </PopoverTrigger>
    <PopoverContent align="end" sideOffset={10} collisionPadding={12} initialFocus={title} className="notification-panel motion-popup glass-surface gap-0 overflow-hidden p-0">
      <MotionSurface kind="popup">
      <div className="border-b p-3">
        <div className="flex items-center justify-between gap-3"><PopoverTitle render={<h2 ref={title} tabIndex={-1} />} className="font-semibold">Notifications</PopoverTitle><Badge variant="outline">{persistent?"TUPAD activity":"Demo only"}</Badge></div>
        <PopoverDescription className="mt-1 text-[11px] leading-4">{persistent?"Saved activity from your authorized TUPAD scope. Latest 50 events.":"Fictional activity. Temporary read state; no live delivery or persistence."}</PopoverDescription>
        <div className="mt-2 flex items-center justify-between gap-2"><p role="status" className="text-xs text-muted-foreground">{unread} unread</p>
          <Button size="sm" variant="ghost" disabled={!unread||pending} onClick={() => { void markRead(visible.map(item => item.id)); title.current?.focus(); }}><CheckCheck aria-hidden="true" />Mark all as read</Button></div>
      </div>
      <div role="region" aria-label={persistent?"TUPAD activity notification list":"Demonstration notification list"} tabIndex={0} className="notification-list overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        {!visible.length ? <div className="grid justify-items-center gap-2 px-6 py-10 text-center"><Inbox className="size-6 text-muted-foreground" aria-hidden="true" /><p className="font-medium">{persistent?"No activity notifications":"No demonstration notifications"}</p><p className="text-xs text-muted-foreground">{persistent?"No activity is available for your current permissions.":"No authorized activity is available in this preview."}</p></div> :
          <ul className="divide-y">{visible.map(item => {
            const presentation = notificationPresentation(item), isUnread = item.unread && !read.has(item.id);
            return <li key={item.id} className={`notification-row py-3 pr-3 ${isUnread ? "bg-accent/30" : "bg-card/30"}`}>
              <Bell className="size-3.5" aria-hidden="true" />
              <div className="flex items-start justify-between gap-2"><span className="text-xs font-medium">{presentation.title}{isUnread && <span className="ml-2 inline-block size-1.5 rounded-full bg-primary" aria-label="Unread" />}</span>
                <time dateTime={item.occurredAt} title={item.occurredAt} className="shrink-0 text-[11px] text-muted-foreground">{notificationAge(item.occurredAt, reference)}</time></div>
              <p className="mt-1 text-[11px] leading-4 text-muted-foreground">{presentation.description}<span className="sr-only"> · {presentation.actor}</span></p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <Link href={presentation.href} prefetch={false} onClick={() => {void markRead([item.id]);}} className="rounded text-xs font-medium text-primary underline-offset-4 hover:underline">Open {presentation.moduleLabel}</Link>
                {isUnread && <Button size="icon-sm" variant="ghost" aria-label={`Mark ${presentation.moduleLabel} activity as read`} disabled={pending} title="Mark as read" onClick={event => { event.currentTarget.closest("li")?.querySelector("a")?.focus(); void markRead([item.id]); }}><Check aria-hidden="true" /></Button>}
              </div>
            </li>;
          })}</ul>}
      </div>
      </MotionSurface>
    </PopoverContent>
  </Popover>;
}

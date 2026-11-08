"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { NavigationLink as Link } from "./navigation-link";
import { Search } from "lucide-react";
import { cn } from "cn";

import { getRouteBreadcrumbs } from "@/config/navigation";
import { buttonVariants } from "@/components/ui/button";
import { AppBreadcrumbs } from "./app-breadcrumbs";
import { UserMenu } from "./user-menu";
import type { ShellUser } from "@/lib/auth/types";
import { NotificationCenter } from "@/features/notifications/notification-center";
import type { ActivityNotification } from "@/features/notifications/model";

export function Topbar({
  pathname,
  mobileTrigger,
  user,
  allowedHrefs,
  tupadOnly = false,
  notifications = [], notificationsLive = false,
  notificationReference = "2026-10-17T00:00:00Z",
  notificationContent,
}: {
  pathname: string;
  mobileTrigger: ReactNode;
  user: ShellUser;
  allowedHrefs: string[];
  tupadOnly?: boolean;
  notifications?: readonly ActivityNotification[]; notificationsLive?: boolean;
  notificationReference?: string;
  notificationContent?:ReactNode;
}) {
  const searchLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (
        event.key.toLowerCase() !== "k" ||
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.shiftKey ||
        event.repeat ||
        event.defaultPrevented
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest(
            "input, textarea, select, [role=combobox], [role=dialog], [role=menu]",
          ))
      )
        return;
      if (!allowedHrefs.includes("/search")) return;
      event.preventDefault();
      searchLink.current?.click();
    }
    document.addEventListener("keydown", handleShortcut);
    return () => document.removeEventListener("keydown", handleShortcut);
  }, [allowedHrefs]);

  return (
    <header className="workspace-topbar glass-surface sticky top-0 z-20 flex h-16 min-w-0 shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-6">
      <div className="flex min-w-0 items-center gap-2">
        {mobileTrigger}
        <AppBreadcrumbs items={getRouteBreadcrumbs(pathname)} />
      </div>
      <div className="flex min-w-0 items-center gap-1 sm:gap-3">
        {allowedHrefs.includes("/search") && <Link ref={searchLink} href="/search" aria-label="Open global search"
          className={cn(buttonVariants({ variant: "outline" }), "workspace-search size-9 min-w-0 overflow-hidden rounded-xl px-0 md:h-9 md:w-auto md:gap-2 md:px-3 xl:w-80 xl:justify-start")}>
            <Search className="size-4" aria-hidden="true" />
            <span className="hidden md:inline xl:hidden">Search</span><span className="hidden min-w-0 flex-1 truncate text-left text-xs xl:block">Search records, applicants, programs…</span>
            <kbd
              className="ml-auto hidden shrink-0 whitespace-nowrap rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground lg:inline"
              aria-hidden="true"
            >
              Ctrl / ⌘ K
            </kbd>
        </Link>}
        {notificationContent??((!tupadOnly||notificationsLive||notifications.some(item=>item.source==="database"))&&<NotificationCenter live={notificationsLive} entries={notifications} reference={notificationReference} allowedHrefs={allowedHrefs} />)}
        <UserMenu profileAvailable={!tupadOnly} user={user} settingsAvailable={allowedHrefs.includes("/administration/settings")} />
      </div>
    </header>
  );
}

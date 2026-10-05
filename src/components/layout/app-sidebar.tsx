import Link from "next/link";
import { PanelsTopLeft } from "lucide-react";

import { appConfig } from "@/config/app";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { SidebarNavigation } from "./sidebar-navigation";

export function AppSidebar({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="flex h-16 shrink-0 items-center gap-3 border-b border-sidebar-border px-5 focus-visible:-outline-offset-4 focus-visible:outline-sidebar-ring"
      >
        <PanelsTopLeft className="size-5 shrink-0" aria-hidden="true" />
        <span>
          <span className="block text-base font-semibold leading-5">
            {appConfig.shortName}
          </span>
          <span className="block text-helper text-sidebar-foreground/80">
            Mercedes
          </span>
        </span>
      </Link>
      <SidebarNavigation pathname={pathname} onNavigate={onNavigate} />
      <div className="shrink-0 border-t border-sidebar-border p-4">
        <div className="mb-2 text-xs text-sidebar-foreground/80">
          Development account placeholder
        </div>
        <div className="flex items-center gap-2.5">
          <Avatar aria-hidden="true">
            <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground">
              SA
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="text-helper font-medium">System Administrator</p>
            <p className="text-xs text-sidebar-foreground/80">
              Super Admin · Auth not connected
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

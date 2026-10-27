import { NavigationLink as Link } from "./navigation-link";
import { PesoBrand } from "@/components/branding/peso-brand";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { SidebarNavigation } from "./sidebar-navigation";
import type { ShellUser } from "@/lib/auth/types";

export function AppSidebar({
  pathname,
  onNavigate,
  user,
  allowedHrefs,
  collapsed = false,
}: {
  pathname: string;
  onNavigate?: () => void;
  user: ShellUser;
  allowedHrefs: string[];
  collapsed?: boolean;
}) {
  return (
    <div className="sidebar-surface flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="flex min-h-20 shrink-0 items-center gap-3 border-b border-sidebar-border px-3 py-4 focus-visible:-outline-offset-4 focus-visible:outline-sidebar-ring"
      >
        <PesoBrand inverse compact={collapsed} />
      </Link>
      <SidebarNavigation pathname={pathname} onNavigate={onNavigate} allowedHrefs={allowedHrefs} collapsed={collapsed} />
      <div className="shrink-0 border-t border-sidebar-border p-4">
        <div className={collapsed ? "sr-only" : "mb-2 text-xs text-sidebar-foreground/80"}>
          Signed-in account
        </div>
        <div className="flex items-center gap-2.5">
          <Avatar aria-hidden="true">
            <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground">
              {user.fullName.split(/\s+/).map((part) => part[0]).slice(0, 2).join("")}
            </AvatarFallback>
          </Avatar>
          <div className={collapsed ? "sr-only" : "min-w-0"}>
            <p className="truncate text-helper font-medium">{user.fullName}</p>
            <p className="text-xs text-sidebar-foreground/80">
              {user.roleName}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

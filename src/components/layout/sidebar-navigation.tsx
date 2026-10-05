import Link from "next/link";

import {
  getNavigationContext,
  navigationGroups,
  type NavigationItem,
} from "@/config/navigation";
import { cn } from "@/lib/utils";

type SidebarNavigationProps = {
  pathname: string;
  onNavigate?: () => void;
};

export function SidebarNavigation({
  pathname,
  onNavigate,
}: SidebarNavigationProps) {
  const activeHref = getNavigationContext(pathname)?.item.href;

  function renderItems(items: readonly NavigationItem[]) {
    return items.map((item) => {
      const Icon = item.icon;
      const active = item.href === activeHref;
      return (
        <li key={item.href}>
          <Link
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "sidebar-link flex min-h-9 items-center gap-2.5 rounded-md border-l-2 border-transparent px-2.5 py-1.5 text-helper transition-colors duration-150 hover:bg-sidebar-accent/40 hover:text-sidebar-accent-foreground focus-visible:outline-sidebar-ring",
              active &&
                "border-sidebar-ring bg-sidebar-accent font-semibold text-sidebar-accent-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
          {item.children?.length ? (
            <ul className="ml-4 mt-1 space-y-0.5">
              {renderItems(item.children)}
            </ul>
          ) : null}
        </li>
      );
    });
  }

  return (
    <nav
      aria-label="Application navigation"
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 [scrollbar-width:thin]"
    >
      <div className="space-y-4">
        {navigationGroups.map((group) => (
          <section key={group.label} aria-label={group.label}>
            <h2 className="mb-1.5 px-3 text-xs font-medium text-sidebar-foreground/80">
              {group.label}
            </h2>
            <ul className="space-y-0.5">{renderItems(group.items)}</ul>
          </section>
        ))}
      </div>
    </nav>
  );
}

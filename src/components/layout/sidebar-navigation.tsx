"use client";

import { NavigationLink as Link } from "./navigation-link";
import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { ActiveNavigationMarker } from "@/components/motion/surface";
import { NavigationPending } from "./navigation-pending";

import {
  getNavigationContext,
  navigationGroups,
  type NavigationItem,
} from "@/config/navigation";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

type SidebarNavigationProps = {
  pathname: string;
  onNavigate?: () => void;
  allowedHrefs: string[];
  collapsed?: boolean;
};

function NavigationBranch({item,active,collapsed,children}:{item:NavigationItem;active:boolean;collapsed:boolean;children:ReactNode}){
  const [state,setState]=useState({active,open:active});const id=useId(),Icon=item.icon;
  // Preserve the branch on sibling transitions. Only entering an active branch
  // opens it automatically; unrelated navigation must not remount/reset it.
  if(state.active!==active)setState({active,open:active||state.open});
  const open=active!==state.active?active||state.open:state.open;
  const button=<button type="button" aria-expanded={open} aria-controls={id} onClick={()=>setState(previous=>({...previous,open:!previous.open}))}
    className={cn("sidebar-link relative flex min-h-11 w-full items-center gap-2 rounded-lg border-l-2 border-transparent px-2.5 py-2 text-helper transition-colors focus-visible:outline-sidebar-ring",active?"border-sidebar-ring bg-sidebar-accent font-semibold text-sidebar-accent-foreground":"hover:bg-sidebar-primary/8")}>
    <Icon className="size-4 shrink-0" aria-hidden="true"/><span className={collapsed?"sr-only":"min-w-0 flex-1 text-left whitespace-normal"}>{item.label}</span><ChevronDown aria-hidden="true" className={cn("size-3 shrink-0",open&&"rotate-180")}/>
  </button>;
  return <li>{collapsed?<Tooltip><TooltipTrigger render={button}/><TooltipContent side="right">{item.label}</TooltipContent></Tooltip>:button}
    <ul id={id} hidden={!open} className={cn("mt-1 space-y-0.5",!collapsed&&"ml-3 border-l border-sidebar-border pl-1")}>{children}</ul></li>;
}

export function SidebarNavigation({
  pathname,
  onNavigate,
  allowedHrefs,
  collapsed = false,
}: SidebarNavigationProps) {
  const activeHref = getNavigationContext(pathname)?.item.href;

  function renderItems(items: readonly NavigationItem[]) {
    return items.filter((item) => allowedHrefs.includes(item.href)).map((item) => {
      const Icon = item.icon;
      const active = item.href === activeHref || (item.href === "/programs/tupad" && pathname.startsWith("/programs/tupad/"));
      if(item.children?.length && item.href!=="/programs/tupad")return <NavigationBranch key={item.href} item={item} active={pathname===item.href||pathname.startsWith(item.href+"/")} collapsed={collapsed}>{renderItems(item.children)}</NavigationBranch>;
      const tooltipId = "sidebar-tip-" + item.href.replace(/[^a-z0-9]/gi, "-");
      // These roots only authorize then redirect; go directly to the same
      // authorized leaf to avoid a second server/authentication round trip.
      const leaf=item.href==="/programs/spes"?"/programs/spes/beneficiaries":item.href==="/programs/tupad"?(allowedHrefs.includes("/programs/tupad/historical")?"/programs/tupad/historical":"/programs/tupad/beneficiaries"):item.href;
      const link = <Link
            href={allowedHrefs.includes(leaf)?leaf:item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            aria-describedby={collapsed ? tooltipId : undefined}
            className={cn(
              "sidebar-link relative flex min-h-10 items-center gap-2.5 rounded-lg border-l-2 border-transparent px-2.5 py-2 pr-5 text-helper transition-colors duration-150 focus-visible:outline-sidebar-ring",
              active ? "border-sidebar-ring bg-sidebar-accent font-semibold text-sidebar-accent-foreground hover:bg-primary-hover" : "hover:bg-sidebar-primary/8 hover:text-sidebar-foreground",
            )}
          >
            {active && <ActiveNavigationMarker />}
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className={collapsed ? "sr-only" : undefined}>{item.label}</span>
            <NavigationPending />
          </Link>;
      return (
        <li key={item.href}>
          {collapsed ? <Tooltip><TooltipTrigger render={link} /><TooltipContent side="right" id={tooltipId} role="tooltip">{item.label}</TooltipContent></Tooltip> : link}
        </li>
      );
    });
  }

  return (
    <TooltipProvider><nav
      aria-label="Application navigation"
      tabIndex={0}
      className="sidebar-scroll-area min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4"
    >
      <div className="space-y-4">
        {navigationGroups.filter((group) => group.items.some((item) => allowedHrefs.includes(item.href))).map((group) => (
          <section key={group.label} aria-label={group.label}>
            <h2 className={collapsed ? "sr-only" : "mb-2 px-3 text-[10px] font-semibold tracking-[0.12em] text-sidebar-foreground/85 uppercase"}>
              {group.label}
            </h2>
            <ul className="space-y-0.5">{renderItems(group.items)}</ul>
          </section>
        ))}
      </div>
    </nav></TooltipProvider>
  );
}

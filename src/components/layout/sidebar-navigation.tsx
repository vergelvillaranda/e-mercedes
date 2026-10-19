"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { ActiveNavigationMarker } from "@/components/motion/surface";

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
  const [open,setOpen]=useState(active);const id=useId(),Icon=item.icon;
  const button=<button type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(previous=>!previous)}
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
      const active = item.href === activeHref;
      if(item.children?.length)return <NavigationBranch key={item.href+pathname} item={item} active={pathname===item.href||pathname.startsWith(item.href+"/")} collapsed={collapsed}>{renderItems(item.children)}</NavigationBranch>;
      const tooltipId = "sidebar-tip-" + item.href.replace(/[^a-z0-9]/gi, "-");
      const link = <Link
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            aria-describedby={collapsed ? tooltipId : undefined}
            className={cn(
              "sidebar-link relative flex min-h-10 items-center gap-2.5 rounded-lg border-l-2 border-transparent px-2.5 py-2 text-helper transition-colors duration-150 focus-visible:outline-sidebar-ring",
              active ? "border-sidebar-ring bg-sidebar-accent font-semibold text-sidebar-accent-foreground hover:bg-primary-hover" : "hover:bg-sidebar-primary/8 hover:text-sidebar-foreground",
            )}
          >
            {active && <ActiveNavigationMarker />}
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className={collapsed ? "sr-only" : undefined}>{item.label}</span>
          </Link>;
      return (
        <li key={item.href}>
          {collapsed ? <Tooltip><TooltipTrigger render={link} /><TooltipContent side="right" id={tooltipId} role="tooltip">{item.label}</TooltipContent></Tooltip> : link}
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

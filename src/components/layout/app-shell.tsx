"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Menu, X, ChevronsLeft, ChevronsRight } from "lucide-react";
import { SidebarPreference } from "./sidebar-preference";
import { useMotionEnabled } from "@/components/motion/surface";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { AppSidebar } from "./app-sidebar";
import { PageContainer } from "./page-container";
import { Topbar } from "./topbar";
import type { ShellUser } from "@/lib/auth/types";
import type { ActivityNotification } from "@/features/notifications/model";

export function AppShell({ children, user, allowedHrefs, tupadOnly = false, notifications = [], notificationsLive = false, notificationReference = "2026-10-17T00:00:00Z", notificationContent }: {
  tupadOnly?: boolean; children: ReactNode; user: ShellUser; allowedHrefs: string[]; notifications?: readonly ActivityNotification[]; notificationsLive?: boolean; notificationReference?: string;notificationContent?:ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const pendingLeft = useRef<number | null>(null);
  const motionEnabled = useMotionEnabled();
  const previousPath = useRef(pathname);

  const setCollapsed = useCallback((collapsed: boolean) => {
    if (collapsed === sidebarCollapsed) return;
    // Read the current visual position before the single layout change. This
    // also preserves continuity when an in-flight transition is reversed.
    pendingLeft.current = motionEnabled && window.matchMedia("(min-width: 1024px)").matches
      ? mainRef.current?.getBoundingClientRect().left ?? null : null;
    setSidebarCollapsed(collapsed);
  }, [sidebarCollapsed, motionEnabled]);
  const sidebarPreference = useMemo(() => ({ collapsed: sidebarCollapsed, setCollapsed }), [sidebarCollapsed, setCollapsed]);

  useLayoutEffect(() => {
    const from = pendingLeft.current;
    pendingLeft.current = null;
    const shell = shellRef.current, workspace = workspaceRef.current, main = mainRef.current;
    if (from === null || !motionEnabled || !shell || !workspace || !main || !workspace.animate
      || !window.matchMedia("(min-width: 1024px)").matches) return;
    const offset = from - main.getBoundingClientRect().left;
    if (Math.abs(offset) < 0.5) return;
    // Resize charts/grids once, then translate without scaling text or running
    // React/layout work on every frame. Match CSS's shortened reversal duration.
    const transition = sidebarRef.current?.getAnimations().find(animation =>
      "transitionProperty" in animation && animation.transitionProperty === "width");
    const timing = transition?.effect?.getComputedTiming().duration;
    const duration = typeof timing === "number" ? timing : 240;
    shell.dataset.sidebarAnimating = "true";
    const animation = workspace.animate([{ transform: `translateX(${offset}px)` }, { transform: "translateX(0)" }], {
      duration, easing: getComputedStyle(shell).getPropertyValue("--motion-ease").trim(), fill: "both",
    });
    const finish = () => {
      animation.onfinish = null;
      animation.cancel();
      delete shell.dataset.sidebarAnimating;
    };
    animation.onfinish = finish;
    const desktop = window.matchMedia("(min-width: 1024px)");
    desktop.addEventListener("change", finish);
    return () => { desktop.removeEventListener("change", finish); finish(); };
  }, [sidebarCollapsed, motionEnabled, pathname]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    function handleBreakpoint(event: MediaQueryListEvent) {
      if (event.matches) setDrawerOpen(false);
    }
    desktop.addEventListener("change", handleBreakpoint);
    return () => desktop.removeEventListener("change", handleBreakpoint);
  }, []);

  useEffect(() => {
    // Move keyboard context into new content after a client-side navigation.
    if (previousPath.current !== pathname) {
      setDrawerOpen(false);
      mainRef.current?.focus({ preventScroll: true });
      previousPath.current = pathname;
    }
  }, [pathname]);

  const mobileTrigger = (
    <SheetTrigger
      render={
        <Button
          variant="ghost"
          size="icon"
          aria-label="Open navigation"
          className="size-11 lg:hidden"
        />
      }
    >
      <Menu className="size-5" aria-hidden="true" />
    </SheetTrigger>
  );

  return (
    <SidebarPreference.Provider value={sidebarPreference}><Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
      <a
        href="#workspace-content"
        className="sr-only fixed top-3 left-3 z-[60] rounded-md bg-card px-4 py-2 text-foreground focus:not-sr-only"
      >
        Skip to main content
      </a>
      <div ref={shellRef} className="app-atmosphere min-h-dvh min-w-0" data-sidebar-collapsed={sidebarCollapsed}>
        <aside
          ref={sidebarRef}
          aria-label="Desktop workspace sidebar"
          className="desktop-sidebar fixed inset-y-0 left-0 z-30 hidden w-60 border border-sidebar-border lg:block"
        >
          <AppSidebar pathname={pathname} user={user} allowedHrefs={allowedHrefs} collapsed={sidebarCollapsed} />
          <Button type="button" className="sidebar-collapse-control" size="icon" aria-label={sidebarCollapsed ? "Expand application sidebar" : "Collapse application sidebar"} aria-expanded={!sidebarCollapsed} onClick={() => setCollapsed(!sidebarCollapsed)}>
            {sidebarCollapsed ? <ChevronsRight aria-hidden="true" /> : <ChevronsLeft aria-hidden="true" />}
          </Button>
        </aside>
        <div ref={workspaceRef} className="workspace-main min-w-0 lg:pl-60">
          <Topbar tupadOnly={tupadOnly} pathname={pathname} mobileTrigger={mobileTrigger} user={user} allowedHrefs={allowedHrefs} notifications={notifications} notificationsLive={notificationsLive} notificationReference={notificationReference} notificationContent={notificationContent}/>
          <main
            ref={mainRef}
            id="workspace-content"
            tabIndex={-1}
            className="min-w-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <PageContainer>{children}</PageContainer>
          </main>
        </div>
      </div>
      <SheetContent
        side="left"
        showCloseButton={false}
        className="w-72! max-w-[calc(100vw-2rem)]! gap-0 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground shadow-none"
      >
        <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
        <SheetDescription className="sr-only">
          Navigate the e-PESO Mercedes modules available to your account.
        </SheetDescription>
        <AppSidebar
          pathname={pathname}
          user={user}
          allowedHrefs={allowedHrefs}
          onNavigate={() => setDrawerOpen(false)}
        />
        <SheetClose
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close navigation"
              className="absolute top-3 right-3 size-11 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:border-sidebar-ring focus-visible:ring-sidebar-ring/50"
            />
          }
        >
          <X className="size-5" aria-hidden="true" />
        </SheetClose>
      </SheetContent>
    </Sheet></SidebarPreference.Provider>
  );
}

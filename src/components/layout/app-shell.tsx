"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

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

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);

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
          className="lg:hidden"
        />
      }
    >
      <Menu className="size-5" aria-hidden="true" />
    </SheetTrigger>
  );

  return (
    <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
      <a
        href="#workspace-content"
        className="sr-only fixed top-3 left-3 z-[60] rounded-md bg-card px-4 py-2 text-foreground focus:not-sr-only"
      >
        Skip to main content
      </a>
      <div className="min-h-dvh min-w-0 bg-background">
        <aside
          aria-label="Desktop workspace sidebar"
          className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-sidebar-border lg:block"
        >
          <AppSidebar pathname={pathname} />
        </aside>
        <div className="min-w-0 lg:pl-60">
          <Topbar pathname={pathname} mobileTrigger={mobileTrigger} />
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
          Navigate e-PESO Mercedes modules. Account information is a development
          placeholder.
        </SheetDescription>
        <AppSidebar
          pathname={pathname}
          onNavigate={() => setDrawerOpen(false)}
        />
        <SheetClose
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close navigation"
              className="absolute top-3 right-3 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:border-sidebar-ring focus-visible:ring-sidebar-ring/50"
            />
          }
        >
          <X className="size-5" aria-hidden="true" />
        </SheetClose>
      </SheetContent>
    </Sheet>
  );
}

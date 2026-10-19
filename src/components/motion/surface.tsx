"use client";

import { useSyncExternalStore } from "react";
import { LazyMotion, MotionConfig, domAnimation, type HTMLMotionProps } from "motion/react";
import * as m from "motion/react-m";
import { cn } from "@/lib/utils";

const query = "(prefers-reduced-motion: reduce)";
const subscribe = (listener: () => void) => {
  const preference = window.matchMedia(query);
  preference.addEventListener("change", listener);
  return () => preference.removeEventListener("change", listener);
};
const client = () => !window.matchMedia(query).matches;
const server = () => false;
const ease = [0.2, 0.65, 0.3, 1] as const;
export const MOTION_DURATION = { card: 0.28, chart: 0.5, section: 0.32, popup: 0.16, micro: 0.16 } as const;

/** SSR is visible and static. Preferences are read only after hydration; no
 * hidden content, timers, route remount keys, data-entry delays or layout tween. */
export function useMotionEnabled() {
  // Motion 14.3's hook snapshots the initial preference. The external store
  // also handles changes while the page is open, with a static SSR snapshot.
  return useSyncExternalStore(subscribe, client, server);
}

type SurfaceProps = Omit<HTMLMotionProps<"div">, "initial" | "animate" | "whileInView" | "transition"> & {
  kind?: keyof typeof MOTION_DURATION;
};
export function MotionSurface({ kind = "card", className, children, ...props }: SurfaceProps) {
  const enabled = useMotionEnabled();
  return <LazyMotion features={domAnimation} strict><MotionConfig reducedMotion={enabled ? "never" : "always"}>
    <m.div {...props} className={cn("motion-surface min-w-0", className)} data-motion={enabled ? kind : "off"}
      initial={false} whileInView={enabled ? { opacity: [0.85, 1], y: [kind === "chart" ? 3 : 4, 0] } : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.04 }} transition={{ duration: enabled ? MOTION_DURATION[kind] : 0, ease }}>
      {children}
    </m.div>
  </MotionConfig></LazyMotion>;
}

/** A small fixed-size marker, not a layout/shared-layout animation of the nav. */
export function ActiveNavigationMarker() {
  const enabled = useMotionEnabled();
  return <LazyMotion features={domAnimation} strict><m.span aria-hidden="true" data-active-marker
    className="absolute inset-y-2 left-0 w-1 rounded-full bg-sidebar-primary-foreground"
    initial={false} animate={enabled ? { opacity: [0.65, 1], scaleY: [0.7, 1] } : { opacity: 1, scaleY: 1 }}
    transition={{ duration: enabled ? MOTION_DURATION.micro : 0, ease }} /></LazyMotion>;
}

"use client";

import { createContext, useContext } from "react";

/** One shell-owned, in-memory presentation preference. Never an access grant.
 * An unwrapped preview cannot pretend to change the application sidebar. */
export const SidebarPreference = createContext<{
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
} | null>(null);
export const useSidebarPreference = () => useContext(SidebarPreference);

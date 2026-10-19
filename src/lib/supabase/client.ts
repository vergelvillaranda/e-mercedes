"use client";
import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseEnvironment } from "./environment";
import { authCookieOptions } from "./cookie-options";
import { createSafeAuthFetch } from "./safe-fetch";

export function createBrowserSupabaseClient() {
  const { url, key } = getSupabaseEnvironment();
  return createBrowserClient(url, key, { cookieOptions: authCookieOptions, global: { fetch: createSafeAuthFetch(url) } });
}

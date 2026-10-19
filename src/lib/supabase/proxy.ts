import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { NextRequest } from "next/server";
import { getSupabaseEnvironment } from "./environment";
import { authCookieOptions } from "./cookie-options";
import { createSafeAuthFetch } from "./safe-fetch";
import { refreshSessionResponse } from "./session-refresh";

export async function updateSession(request: NextRequest) {
  return refreshSessionResponse(request, (cookies) => {
    const { url, key } = getSupabaseEnvironment();
    return createServerClient(url, key, {
      cookieOptions: authCookieOptions,
      global: { fetch: createSafeAuthFetch(url) },
      cookies,
    });
  });
}

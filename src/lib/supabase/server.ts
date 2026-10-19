import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnvironment } from "./environment";
import { authCookieOptions, isAuthCookie } from "./cookie-options";
import { createSafeAuthFetch } from "./safe-fetch";

export async function createServerSupabaseClient(writeCookies = false) {
  const { url, key } = getSupabaseEnvironment();
  const store = await cookies();
  return createServerClient(url, key, {
    cookieOptions: authCookieOptions,
    global: { fetch: createSafeAuthFetch(url) },
    cookies: {
      getAll: () => store.getAll(),
      setAll(values) {
        // Rendering cannot write cookies; Proxy refreshes before rendering.
        // Actions explicitly opt in. Never swallow Action cookie-write failures.
        if (writeCookies) values.forEach(({ name, value, options }) => store.set(name, value, options));
      },
    },
  });
}

export async function clearApplicationSession() {
  const store = await cookies();
  for (const cookie of store.getAll()) {
    if (isAuthCookie(cookie.name)) store.set(cookie.name, "", { ...authCookieOptions, maxAge: 0 });
  }
}

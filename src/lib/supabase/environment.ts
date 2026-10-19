import { z } from "zod";

export class SupabaseConfigurationError extends Error {
  constructor() { super("Supabase authentication configuration is invalid."); }
}

export function readSupabaseEnvironment(input: {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  NODE_ENV?: string;
}) {
  try {
    const url = new URL(z.string().min(1).parse(input.NEXT_PUBLIC_SUPABASE_URL));
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol !== "https:" && !(local && url.protocol === "http:" && input.NODE_ENV !== "production")) ||
        url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error();
    const key = z.string().regex(/^sb_publishable_[A-Za-z0-9_-]{20,}$/)
      .parse(input.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    return { url: url.origin, key };
  } catch { throw new SupabaseConfigurationError(); }
}

export function getSupabaseEnvironment() {
  // Explicit properties are necessary for Next's public-variable substitution.
  return readSupabaseEnvironment({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NODE_ENV: process.env.NODE_ENV,
  });
}

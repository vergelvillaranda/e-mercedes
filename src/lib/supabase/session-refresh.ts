import { NextResponse, type NextRequest } from "next/server";
import type { CookieMethodsServer } from "@supabase/ssr";
import { safeRedirect } from "@/lib/auth/redirect";

type VerifiedClaimsClient = {
  auth: { getClaims(): Promise<{ data: { claims: { sub?: string } } | null; error: unknown }> };
};

// The server-only caller supplies the official verifier. Injection keeps cookie
// propagation/redirect tests offline; no claims are supplied by request input.
export async function refreshSessionResponse(
  request: NextRequest,
  createVerifier: (cookies: CookieMethodsServer) => VerifiedClaimsClient,
) {
  let response = NextResponse.next({ request });
  try {
    const supabase = createVerifier({
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        values.forEach(({ name, value }) => request.cookies.set(name, value));
        const previous = response.cookies.getAll();
        response = NextResponse.next({ request });
        previous.forEach((cookie) => response.cookies.set(cookie));
        values.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    });
    const { data, error } = await supabase.auth.getClaims();
    if ((!data?.claims?.sub || error) && request.nextUrl.pathname !== "/login") {
      const destination = new URL("/login", request.url);
      destination.searchParams.set("next", safeRedirect(request.nextUrl.pathname));
      const redirected = NextResponse.redirect(destination);
      response.cookies.getAll().forEach((cookie) => redirected.cookies.set(cookie));
      response = redirected;
    }
  } catch {
    response = new NextResponse("Authentication is temporarily unavailable.", { status: 503 });
  }
  // Also apply to redirects, failures and subsequent cookie writes. Do not
  // depend on SSR only sending these headers on its first write per request.
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  return response;
}

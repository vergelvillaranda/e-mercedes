import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";
import { isReleaseRouteEnabled } from "@/config/release";

export async function proxy(request: NextRequest) {
  if (!isReleaseRouteEnabled(request.nextUrl.pathname)) return new NextResponse(
    "This feature is unavailable in the TUPAD-only release.",
    { status: 404, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } },
  );
  return updateSession(request);
}
export const config = {
  // Fail closed for future application routes too; static assets are excluded.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};

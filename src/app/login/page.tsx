import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginPresentation } from "@/components/branding/login-presentation";
import { requireActiveProfile } from "@/lib/auth/server";
import { safeRedirect } from "@/lib/auth/redirect";
import { AccessError } from "@/lib/auth/policy";
import { Button } from "@/components/ui/button";
import { LoginForm } from "./login-form";
import { logout } from "./actions";
import { Suspense } from "react";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in | e-PESO Mercedes", robots: { index: false, follow: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reason?: string }> }) {
  const params = await searchParams;
  const next = safeRedirect(params.next);
  return <LoginPresentation><Suspense fallback={<p role="status" className="py-4 text-sm text-muted-foreground">Checking your session…</p>}>
    <LoginSession next={next} reason={params.reason}/>
  </Suspense></LoginPresentation>;
}

async function LoginSession({next,reason}:{next:string;reason?:string}) {
  let active = false;
  let blocked = false;
  try { await requireActiveProfile(); active = true; }
  catch (error) { blocked = error instanceof AccessError && ["disabled", "missing_profile"].includes(error.reason); }
  if (active) redirect(next);
  return (
    <>
        {(blocked || reason === "access") && <p role="status" className="mb-5 border-l-2 border-primary bg-muted p-3 text-sm">
          Application access is unavailable for this account. If your account has been disabled, contact your administrator.
        </p>}
        <LoginForm next={next} />
        {blocked && <form action={logout} className="mt-3"><Button variant="outline" className="w-full">Clear session and sign out</Button></form>}
    </>
  );
}

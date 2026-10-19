import Link from "next/link";
import { requirePageAccess } from "@/lib/auth/server";
import { Button } from "@/components/ui/button";
import { logout } from "@/app/login/actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Access restricted | e-PESO Mercedes", robots: { index: false, follow: false } };
export default async function AccessDeniedPage() {
  await requirePageAccess();
  return <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-6 py-12">
    <p className="text-sm font-medium text-primary">e-PESO Mercedes</p>
    <h1 className="text-2xl font-semibold">Access restricted</h1>
    <p className="text-sm text-muted-foreground">Your account does not have permission to access this area. Contact your administrator if you need access.</p>
    <div className="flex flex-wrap gap-3">
      <Button render={<Link href="/dashboard" />}>Return to workspace</Button>
      <form action={logout}><Button variant="outline">Sign out</Button></form>
    </div>
  </main>;
}

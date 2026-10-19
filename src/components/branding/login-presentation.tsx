import type { ReactNode } from "react";
import { FolderLock, ShieldCheck, UsersRound } from "lucide-react";
import { PesoBrand } from "./peso-brand";

export function LoginPresentation({ children }: { children: ReactNode }) {
  return <main className="login-atmosphere app-atmosphere flex min-h-dvh items-center justify-center px-4 py-5 sm:px-8 sm:py-8">
    <div className="login-frame grid w-full max-w-5xl overflow-hidden rounded-2xl border border-white/70 lg:grid-cols-[1fr_1.05fr]">
      <aside aria-label="PESO office identity" className="login-identity flex min-w-0 flex-col justify-between gap-5 bg-sidebar p-5 text-sidebar-foreground sm:gap-8 sm:p-8 lg:p-10">
        <PesoBrand inverse />
        <div>
          <p className="mb-3 text-xs font-medium tracking-widest text-sidebar-foreground/85 uppercase">Employee workspace</p>
          <h2 className="max-w-xs text-3xl leading-tight font-semibold tracking-tight">Public service.<br />Organized records.</h2>
          <p className="mt-4 max-w-sm text-sm leading-6 text-sidebar-foreground/80">A focused workspace for the Public Employment Service Office of Mercedes, Camarines Norte.</p>
          <ul className="mt-7 grid gap-3 text-sm text-sidebar-foreground/85">
            <li className="flex items-center gap-3"><FolderLock className="size-4" aria-hidden="true" />Permission-based program access</li>
            <li className="flex items-center gap-3"><UsersRound className="size-4" aria-hidden="true" />For authorized office personnel</li>
          </ul>
        </div>
        <p className="border-t border-sidebar-border pt-5 text-xs text-sidebar-foreground/85">Municipality of Mercedes · Camarines Norte</p>
      </aside>
      <section aria-labelledby="login-title" className="login-panel glass-surface m-3 flex min-w-0 flex-col justify-center p-5 sm:m-5 sm:p-8 lg:p-8">
        <p className="mb-2 text-xs font-semibold tracking-wider text-primary uppercase">e-PESO Mercedes</p>
        <h1 id="login-title" className="text-2xl font-semibold tracking-tight">Sign in to your workspace</h1>
        <p className="mt-2 mb-7 text-sm leading-6 text-muted-foreground">Use your administrator-provided office account.</p>
        {children}
        <p className="mt-7 flex items-start gap-2 border-t pt-5 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />Account access is managed by your administrator. Public registration is not available.</p>
      </section>
    </div>
  </main>;
}

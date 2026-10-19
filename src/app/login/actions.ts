"use server";
import { redirect } from "next/navigation";
import { createServerSupabaseClient, clearApplicationSession } from "@/lib/supabase/server";
import { loadAuthorizationContext } from "@/lib/auth/repository";
import { recordSecurityEvent } from "@/lib/auth/audit";
import { loginSchema, type LoginState } from "@/lib/auth/validation";
import { safeRedirect } from "@/lib/auth/redirect";

export async function login(_previous: LoginState, form: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Check the sign-in fields.", fieldErrors: {
    email: parsed.error.issues.some((issue) => issue.path[0] === "email") ? "Enter a valid email address." : undefined,
    password: parsed.error.issues.some((issue) => issue.path[0] === "password") ? "Enter a password of at most 1,024 characters." : undefined,
  } };
  let destination = "/dashboard";
  try {
    const supabase = await createServerSupabaseClient(true);
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error) { await clearApplicationSession(); return { error: "Invalid sign-in credentials." }; }
    try {
      const { data, error: verificationError } = await supabase.auth.getUser();
      if (verificationError || !data.user || data.user.is_anonymous) throw new Error();
      await loadAuthorizationContext(data.user.id);
      await recordSecurityEvent(data.user.id, "LOGIN");
    } catch {
      try { await supabase.auth.signOut({ scope: "local" }); } finally { await clearApplicationSession(); }
      return { error: "Application access is unavailable for this account. Contact your administrator." };
    }
    destination = safeRedirect(form.get("next"));
  } catch {
    await clearApplicationSession();
    return { error: "Sign-in is temporarily unavailable. Please try again." };
  }
  // redirect throws framework control flow; never catch it as an Auth failure.
  redirect(destination);
}

export async function logout() {
  try {
    const supabase = await createServerSupabaseClient(true);
    try {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        try { await recordSecurityEvent(data.user.id, "LOGOUT"); }
        catch { console.warn("AUTH_LOGOUT_AUDIT_UNAVAILABLE"); }
      }
    } finally {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) console.warn("AUTH_SESSION_REVOCATION_UNAVAILABLE");
    }
  } catch { console.warn("AUTH_LOGOUT_UNAVAILABLE"); }
  finally { await clearApplicationSession(); }
  redirect("/login");
}

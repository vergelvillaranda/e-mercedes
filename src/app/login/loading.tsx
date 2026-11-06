import { LoginPresentation } from "@/components/branding/login-presentation";
export default function Loading() {
  return <LoginPresentation><p role="status" className="py-4 text-sm text-muted-foreground">Opening sign in…</p></LoginPresentation>;
}

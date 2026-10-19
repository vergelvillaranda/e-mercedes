import type { LoginState } from "../../../src/lib/auth/validation";

// TEST ONLY: client fetch transport substitutes for the compiled Next Action
// wire protocol. The fixture server invokes the unchanged real login/logout.
export async function login(_previous: LoginState, form: FormData): Promise<LoginState> {
  const response = await fetch("/__r03/login", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: form.get("email"), password: form.get("password"), next: form.get("next") }) });
  const data = await response.json();
  if (data.redirected) { window.location.assign(data.redirected); return {}; }
  return data.result || { error: "Sign-in is temporarily unavailable. Please try again." };
}
export async function logout() {
  const response = await fetch("/__r03/logout", { method: "POST" });
  const data = await response.json(); window.location.assign(data.redirected || "/login");
}

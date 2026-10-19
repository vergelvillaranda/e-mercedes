import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { refreshSessionResponse } from "../../src/lib/supabase/session-refresh";

const base = "https://workspace.example.invalid";
function request(path: string) { return new NextRequest(`${base}${path}`); }

test("unauthenticated protected requests redirect to login with a safe internal next", async () => {
  const response = await refreshSessionResponse(request("/reports"), () => ({ auth: { getClaims: async () => ({ data: null, error: null }) } }));
  assert.equal(response.status, 307);
  const location = new URL(response.headers.get("location")!);
  assert.equal(location.origin, base);
  assert.equal(location.pathname, "/login");
  assert.equal(location.searchParams.get("next"), "/reports");
  assert.match(response.headers.get("cache-control")!, /private, no-store/);
});
test("login requests do not loop and verified claims pass to server authorization", async () => {
  const login = await refreshSessionResponse(request("/login"), () => ({ auth: { getClaims: async () => ({ data: null, error: null }) } }));
  const protectedResponse = await refreshSessionResponse(request("/reports"), () => ({ auth: { getClaims: async () => ({ data: { claims: { sub: "synthetic-user-id" } }, error: null }) } }));
  assert.equal(login.status, 200);
  assert.equal(protectedResponse.status, 200);
  assert.equal(login.headers.get("location"), null);
});
test("claim verification errors never accept a purported identity", async () => {
  const response = await refreshSessionResponse(request("/reports"), () => ({ auth: { getClaims: async () => ({ data: { claims: { sub: "synthetic-user-id" } }, error: { message: "synthetic private detail" } }) } }));
  assert.equal(response.status, 307);
});
test("refreshed chunk cookies reach downstream request AND redirect response", async () => {
  const incoming = request("/reports");
  const response = await refreshSessionResponse(incoming, (cookies) => ({ auth: { getClaims: async () => {
    await cookies.setAll!([{ name: "e-peso-auth.0", value: "synthetic-first", options: { path: "/", sameSite: "lax", secure: true } }], { "Cache-Control": "private, no-store", Expires: "0" });
    await cookies.setAll!([{ name: "e-peso-auth.1", value: "synthetic-second", options: { path: "/", secure: true } }], {});
    return { data: null, error: null };
  } } }));
  assert.equal(response.status, 307);
  assert.equal(incoming.cookies.get("e-peso-auth.0")?.value, "synthetic-first");
  assert.equal(incoming.cookies.get("e-peso-auth.1")?.value, "synthetic-second");
  assert.equal(response.cookies.get("e-peso-auth.0")?.value, "synthetic-first");
  assert.equal(response.cookies.get("e-peso-auth.1")?.value, "synthetic-second");
  assert.equal(response.cookies.get("e-peso-auth.0")?.secure, true);
  assert.match(response.headers.get("cache-control")!, /no-store/);
  assert.equal(response.headers.get("expires"), "0");
});
test("configuration or verifier exceptions fail closed with sanitized 503 and no-store", async () => {
  const response = await refreshSessionResponse(request("/reports"), () => { throw new Error("synthetic private configuration detail"); });
  assert.equal(response.status, 503);
  assert.equal(await response.text(), "Authentication is temporarily unavailable.");
  assert.match(response.headers.get("cache-control")!, /no-store/);
});

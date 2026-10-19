import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { inspect } from "node:util";
import vm from "node:vm";
import ts from "typescript";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSafeAuthFetch } from "../../src/lib/supabase/safe-fetch";

// Reserved-domain/synthetic fixtures only. No environment loader or real Auth.
const origin = "https://diagnostics.example.invalid";
const endpoint = origin + "/auth/v1/token?grant_type=password";
const canaries = ["TEST_ACCESS_CANARY", "TEST_REFRESH_CANARY", "TEST_PASSWORD_CANARY", "TEST_COOKIE_CANARY", "TEST_IDENTITY_CANARY"];
const privateText = canaries.join(" ");
const fetchAuth = createSafeAuthFetch(origin);
const jsonError = (code = "invalid_credentials", status = 400, headers: HeadersInit = {}) =>
  new Response(JSON.stringify({ message: privateText, code, credentials: privateText, nested: { cookie: privateText } }),
    { status, headers: { "Content-Type": "application/json", ...headers } });

function transport(t: TestContext, responder: typeof fetch) {
  let calls = 0;
  // This replaces only test-process transport; no real fetch is retained/called.
  t.mock.method(globalThis, "fetch", async (...args: Parameters<typeof fetch>) => { calls++; return responder(...args); });
  return () => calls;
}
function assertNoPrivate(value: unknown) {
  // Boolean assertion avoids printing captured diagnostic arguments on failure.
  const output = inspect(value, { depth: 12 });
  assert.equal(canaries.some(marker => output.includes(marker)), false, "Synthetic sensitive content crossed the diagnostic boundary");
}
function isolatedSdk() {
  const logs: unknown[][] = [];
  const capture = (...args: unknown[]) => { logs.push(args); };
  // Actual installed official bundle, evaluated unchanged with its OWN console.
  // No global console override and no R03 harness suppression. All SDK console
  // arguments are retained in memory before any assertion/redaction.
  const context = vm.createContext({
    console: { log: capture, warn: capture, error: capture, trace: capture },
    URL, Headers, Request, Response, AbortSignal, AbortController, TextEncoder, TextDecoder,
    crypto: globalThis.crypto, setTimeout, clearTimeout, setInterval, clearInterval,
    fetch: async () => { throw new Error("OFFLINE_UNEXPECTED_SDK_NETWORK"); },
    WebSocket: class { constructor() { throw new Error("OFFLINE_UNEXPECTED_SDK_SOCKET"); } },
  });
  vm.runInContext(readFileSync("node_modules/@supabase/supabase-js/dist/umd/supabase.js", "utf8"), context,
    { filename: "installed-offline-supabase.js" });
  const createClient = vm.runInContext("supabase.createClient", context) as (url: string, key: string, options: unknown) => SupabaseClient;
  const storage = new Map<string, string>();
  const makeClient = (fetcher: typeof fetch = fetchAuth) => createClient(origin, "sb_publishable_" + "synthetic".repeat(4), {
    global: { fetch: fetcher }, auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: true, storageKey: "offline-session",
      storage: { getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => { storage.set(key, value); }, removeItem: (key: string) => { storage.delete(key); } } },
  });
  return { logs, storage, makeClient };
}
function session(seconds: number) {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return { access_token: [encode({ alg: "HS256", typ: "JWT" }), encode({ exp, sub: "synthetic-user" }), encode("synthetic-signature")].join("."),
    refresh_token: canaries[1], expires_at: exp, expires_in: seconds, token_type: "bearer",
    user: { id: "synthetic-user", aud: "authenticated", role: "authenticated", email: "operator@example.invalid", app_metadata: {}, user_metadata: {}, created_at: new Date(0).toISOString() } };
}
async function initialSession(client: SupabaseClient) {
  await client.auth.initialize();
  const ready = Promise.withResolvers<void>();
  const { data } = client.auth.onAuthStateChange(event => { if (event === "INITIAL_SESSION") ready.resolve(); });
  const timer = setTimeout(() => ready.reject(new Error("OFFLINE_INITIAL_SESSION_TIMEOUT")), 2000);
  try { await ready.promise; await new Promise(resolve => setTimeout(resolve, 0)); }
  finally { clearTimeout(timer); data.subscription.unsubscribe(); client.auth.stopAutoRefresh(); }
}

test("diagnostics: failed Auth body, status text and unapproved headers are not forwarded", async t => {
  transport(t, async () => new Response(JSON.stringify({ msg: privateText, error: privateText, error_description: privateText,
    code: "invalid_credentials", password: canaries[2], refresh_token: canaries[1] }),
  { status: 401, statusText: privateText, headers: { "x-private": privateText, "set-cookie": privateText } }));
  const result = await fetchAuth(endpoint);
  assert.equal(result.status, 401); assert.equal(result.statusText, "");
  assert.equal(result.headers.get("set-cookie"), null); assert.equal(result.headers.get("x-private"), null);
  const body = await result.json(); assert.equal(body.code, "invalid_credentials");
  assert.equal(body.message, "AUTH_PROVIDER_REQUEST_REJECTED"); assertNoPrivate(body);
});
test("diagnostics: unknown codes and provider weak-password details are allowlisted", async t => {
  transport(t, async () => new Response(JSON.stringify({ code: privateText, error_code: privateText, message: privateText,
    weak_password: { message: privateText, reasons: ["length", "characters", "pwned", privateText, "length"] } }), { status: 400 }));
  const body = await (await fetchAuth(endpoint)).json();
  assert.equal(body.code, undefined); assert.equal(body.error_code, undefined);
  assert.deepEqual(body.weak_password.reasons, ["length", "characters", "pwned"]); assertNoPrivate(body);
});
for (const [status, category] of [[429, "AUTH_PROVIDER_RATE_LIMITED"], [503, "AUTH_PROVIDER_UNAVAILABLE"], [400, "AUTH_SESSION_REJECTED"]] as const) {
  test(`diagnostics: safe category and HTTP ${status} remain observable`, async t => {
    transport(t, async () => jsonError("refresh_token_not_found", status));
    const response = await fetchAuth(endpoint); const body = await response.json();
    assert.equal(response.status, status); assert.equal(body.message, category); assert.equal(body.code, "refresh_token_not_found"); assertNoPrivate(body);
  });
}
test("diagnostics: bounded retry/API-version metadata retained without copying arbitrary headers", async t => {
  transport(t, async () => jsonError("over_request_rate_limit", 429, { "retry-after": "30", "x-supabase-api-version": "2024-01-01", "x-private": privateText }));
  const response = await fetchAuth(endpoint);
  assert.equal(response.headers.get("retry-after"), "30"); assert.equal(response.headers.get("x-supabase-api-version"), "2024-01-01");
  assertNoPrivate([...response.headers]);
});
test("diagnostics: untrusted retry/version metadata discarded", async t => {
  transport(t, async () => jsonError("over_request_rate_limit", 429, { "retry-after": privateText, "x-supabase-api-version": privateText }));
  const response = await fetchAuth(endpoint); assert.equal(response.headers.get("retry-after"), null);
  assert.equal(response.headers.get("x-supabase-api-version"), null); assertNoPrivate([...response.headers]);
});
for (const [name, body] of [["malformed JSON", "{\"secret\":" + privateText], ["HTML", "<html>" + privateText],
  ["oversized JSON", JSON.stringify({ msg: privateText + "x".repeat(20_000) })], ["JSON array", JSON.stringify([privateText])], ["null", "null"]]) {
  test(`diagnostics: ${name} failures produce fixed errors`, async t => {
    transport(t, async () => new Response(body, { status: 502, statusText: privateText }));
    const response = await fetchAuth(endpoint); assert.equal(response.status, 502);
    const data = await response.json(); assert.equal(data.message, "AUTH_PROVIDER_UNAVAILABLE"); assertNoPrivate(data);
  });
}
test("diagnostics: oversized streamed errors are bounded and cancelled", async t => {
  let cancelled = false;
  transport(t, async () => new Response(new ReadableStream({
    pull(controller) { controller.enqueue(new TextEncoder().encode(privateText + "x".repeat(17_000))); },
    cancel() { cancelled = true; },
  }), { status: 400 }));
  assertNoPrivate(await (await fetchAuth(endpoint)).json()); assert.equal(cancelled, true);
});
test("diagnostics: stream failures do not retain original error/cause", async t => {
  transport(t, async () => new Response(new ReadableStream({ start(controller) { controller.error(new Error(privateText)); } }), { status: 500 }));
  const response = await fetchAuth(endpoint); assert.equal(response.status, 500); assertNoPrivate(await response.json());
});
test("diagnostics: success including session body is passed through by identity", async t => {
  const success = new Response(JSON.stringify(session(3600)), { status: 200 });
  transport(t, async () => success); const response = await fetchAuth(endpoint);
  assert.equal(response === success, true); assert.equal(response.bodyUsed, false);
  assert.equal((await response.json()).refresh_token === canaries[1], true);
});
test("diagnostics: unrelated origin/path responses are not rewritten or consumed", async t => {
  for (const url of ["https://other.example.invalid/auth/v1/token", origin + "/rest/v1/records", origin + "/auth/v1-lookalike/token"]) {
    const response = jsonError(); transport(t, async () => response);
    const result = await fetchAuth(url); assert.equal(result === response, true); assert.equal(result.bodyUsed, false);
  }
});
test("diagnostics: request headers/body and explicit abort signal unchanged; transport exception sanitized", async t => {
  const controller = new AbortController(); controller.abort(new Error(privateText));
  const options = { method: "POST", body: privateText, headers: { Authorization: privateText, Cookie: canaries[3] }, signal: controller.signal };
  transport(t, async (_input, init) => {
    assert.equal(init?.body === options.body, true); assert.equal(init?.headers === options.headers, true);
    assert.equal(init?.signal === controller.signal, true); throw new Error(privateText, { cause: privateText });
  });
  await assert.rejects(fetchAuth(endpoint, options), (error: unknown) => {
    assertNoPrivate(error); return error instanceof Error && error.message === "Authentication network request failed." && !error.cause;
  });
});

test("SDK control: unsanitized HTTP failure reproduces private initial-session diagnostic", async t => {
  transport(t, async () => jsonError("refresh_token_not_found"));
  const sdk = isolatedSdk(); sdk.storage.set("offline-session", JSON.stringify(session(-3600)));
  await initialSession(sdk.makeClient(globalThis.fetch));
  assert.equal(sdk.logs.length > 0, true);
  assert.equal(inspect(sdk.logs).includes(canaries[0]), true, "Control must reproduce the provider-message path");
  // Captured synthetic values deliberately never printed or used in assertions' actual/expected payloads.
});
test("SDK regression: expired rejected refresh logs safe category, never provider secrets/objects", async t => {
  const calls = transport(t, async () => jsonError("refresh_token_not_found"));
  const sdk = isolatedSdk(); sdk.storage.set("offline-session", JSON.stringify(session(-3600)));
  const client = sdk.makeClient(); await initialSession(client);
  assert.equal(calls() > 0, true); assert.equal(sdk.logs.length > 0, true); assertNoPrivate(sdk.logs);
  assert.equal(inspect(sdk.logs).includes("AUTH_SESSION_REJECTED"), true);
  assert.equal(sdk.storage.has("offline-session"), false);
  const { data } = await client.auth.getSession(); assert.equal(data.session, null);
});
for (const modern of [false, true]) {
  test(`SDK regression: ${modern ? "modern" : "legacy"} session_not_found retains special error semantics`, async t => {
    transport(t, async () => new Response(JSON.stringify({ message: privateText, [modern ? "code" : "error_code"]: "session_not_found" }),
      { status: 400, headers: modern ? { "x-supabase-api-version": "2024-01-01" } : {} }));
    const sdk = isolatedSdk(); const { error } = await sdk.makeClient().auth.getUser(canaries[0]);
    assert.equal(error?.name, "AuthSessionMissingError"); assertNoPrivate(error); assertNoPrivate(sdk.logs);
  });
}
test("SDK regression: failed proactive refresh retains still-valid session", async t => {
  transport(t, async () => jsonError("refresh_token_already_used"));
  const sdk = isolatedSdk(); sdk.storage.set("offline-session", JSON.stringify(session(10)));
  const client = sdk.makeClient(); await initialSession(client);
  const { data } = await client.auth.getSession(); assert.equal(data.session !== null, true);
  assert.equal(sdk.storage.has("offline-session"), true); assertNoPrivate(sdk.logs);
});
test("SDK regression: infrastructure error still retryable with unchanged status", async t => {
  transport(t, async () => new Response(privateText, { status: 503, statusText: privateText }));
  const sdk = isolatedSdk(); const { error } = await sdk.makeClient().auth.getUser(canaries[0]);
  assert.equal(error?.name, "AuthRetryableFetchError"); assert.equal(error?.status, 503);
  assert.equal(error?.message, "AUTH_PROVIDER_UNAVAILABLE"); assertNoPrivate(error); assertNoPrivate(sdk.logs);
});
test("SDK regression: invalid login retains failure and safe code without provider body", async t => {
  transport(t, async () => jsonError("invalid_credentials", 400, { "x-supabase-api-version": "2024-01-01" }));
  const sdk = isolatedSdk(); const { data, error } = await sdk.makeClient().auth.signInWithPassword({ email: "operator@example.invalid", password: canaries[2] });
  assert.equal(data.session, null); assert.equal(error?.code, "invalid_credentials"); assertNoPrivate(error); assertNoPrivate(sdk.logs);
});
test("SDK regression: unknown provider code is not retained in error or diagnostics", async t => {
  transport(t, async () => jsonError(privateText, 401, { "x-supabase-api-version": "2024-01-01" }));
  const sdk = isolatedSdk(); const { error } = await sdk.makeClient().auth.getUser(canaries[0]);
  assert.equal(error?.status, 401); assert.equal(error?.code, undefined); assertNoPrivate(error); assertNoPrivate(sdk.logs);
});
for (const modern of [false, true]) {
  test(`SDK regression: ${modern ? "modern" : "legacy"} weak-password classification retains only known reasons`, async t => {
    transport(t, async () => new Response(JSON.stringify({ message: privateText, ...(modern ? { code: "weak_password" } : {}),
      weak_password: { message: privateText, reasons: ["length", privateText] } }),
    { status: 400, headers: modern ? { "x-supabase-api-version": "2024-01-01" } : {} }));
    const sdk = isolatedSdk(); const { error } = await sdk.makeClient().auth.signInWithPassword({ email: "operator@example.invalid", password: canaries[2] });
    assert.equal(error?.name, "AuthWeakPasswordError");
    assert.equal(error !== null && "reasons" in error && JSON.stringify(error.reasons) === '["length"]', true);
    assertNoPrivate(error); assertNoPrivate(sdk.logs);
  });
}
test("SDK regression: transport errors remain retryable without raw causes", async t => {
  transport(t, async () => { throw new Error(privateText, { cause: privateText }); });
  const sdk = isolatedSdk(); const { error } = await sdk.makeClient().auth.getUser(canaries[0]);
  assert.equal(error?.name, "AuthRetryableFetchError"); assert.equal(error?.message, "Authentication network request failed.");
  assertNoPrivate(error); assertNoPrivate(sdk.logs);
});
test("SDK regression: logout failure retains status and safe diagnostics", async t => {
  const calls = transport(t, async input => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    assert.equal(url.pathname, "/auth/v1/logout"); return jsonError("unexpected_failure", 500);
  });
  const sdk = isolatedSdk(); sdk.storage.set("offline-session", JSON.stringify(session(3600)));
  const { error } = await sdk.makeClient().auth.signOut({ scope: "local" });
  assert.equal(calls(), 1); assert.equal(error?.status, 500); assertNoPrivate(error); assertNoPrivate(sdk.logs);
  // Application Action cleanup on this failure is exercised by the unchanged R03 suite.
});
test("application logging contract: Auth logs remain predefined strings, not provider objects", () => {
  const files = ["src/app/login/actions.ts", "src/lib/supabase/safe-fetch.ts", "src/lib/supabase/server.ts", "src/lib/supabase/client.ts",
    "src/lib/supabase/proxy.ts", "src/lib/supabase/session-refresh.ts", "src/lib/auth/server.ts"];
  const allowed = new Set(["AUTH_LOGOUT_AUDIT_UNAVAILABLE", "AUTH_SESSION_REVOCATION_UNAVAILABLE", "AUTH_LOGOUT_UNAVAILABLE"]);
  let calls = 0;
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(source) === "console") {
        calls++; assert.equal(node.arguments.length, 1);
        assert.equal(ts.isStringLiteral(node.arguments[0]) && allowed.has((node.arguments[0] as ts.StringLiteral).text), true);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.equal(calls, 3);
  for (const file of ["server", "client", "proxy"]) {
    const source = readFileSync(path.join("src/lib/supabase", file + ".ts"), "utf8");
    assert.equal(source.includes("fetch: createSafeAuthFetch(url)"), true);
  }
});

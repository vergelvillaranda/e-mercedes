/** Test-only source loader: unchanged application helpers + official SSR SDK.
 * Only provider transport, DB context/audit and rendering boundaries are mocked.
 * No .env loading, sockets, SQL client or real credentials are permitted.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import type { PermissionKey, ProgramKey, SystemRoleKey } from "../../../src/db/catalog";
import type { AuthorizationContext } from "../../../src/lib/auth/types";
import type { Profile, Role } from "../../../src/db/types";

const nodeRequire = createRequire(import.meta.url);
// Next's standalone runtime requires the same global installed by its server.
Object.assign(globalThis, { AsyncLocalStorage });
const { workAsyncStorage } = nodeRequire("next/dist/server/app-render/work-async-storage.external");
const { workUnitAsyncStorage } = nodeRequire("next/dist/server/app-render/work-unit-async-storage.external");
const { RequestCookies, ResponseCookies } = nodeRequire("next/dist/server/web/spec-extension/cookies");
const { RequestCookiesAdapter, createCookiesWithMutableAccessCheck } = nodeRequire("next/dist/server/web/spec-extension/adapters/request-cookies");
const { getURLFromRedirectError } = nodeRequire("next/dist/client/components/redirect");
const { NextRequest } = nodeRequire("next/server");

export const syntheticEmail = "operator@example.invalid";
export const syntheticPassword = "Synthetic-only-password-123!";
const origin = "https://r03-auth.example.invalid";
const userId = "00000000-0000-4000-8000-000000000001";
const roleId = "00000000-0000-4000-8000-000000000002";
const now = new Date(0);
const privateMarker = "SYNTHETIC_PRIVATE_RECORD_MUST_NOT_LEAVE_BOUNDARY";
const violations: string[] = [];
function boundaryViolation(code: string): never { violations.push(code); throw new Error(code); }
export function offlineBoundaryViolationCount() { return violations.length; }

export type Scenario = {
  role?: SystemRoleKey; grants?: readonly PermissionKey[]; programs?: readonly ProgramKey[];
  disabled?: boolean; missingProfile?: boolean; anonymous?: boolean;
  invalidCredentials?: boolean; providerFailure?: boolean; databaseFailure?: boolean;
  auditFailure?: boolean; verificationFailure?: boolean; refreshFailure?: boolean;
  logoutFailure?: boolean; cookieWriteFailure?: boolean; largeSession?: boolean;
};
type State = {
  scenario: Scenario; calls: string[]; audit: string[]; warnings: string[];
  tokens: Set<string>; refreshTokens: Set<string>; contextReads: number;
};
const transportState = new AsyncLocalStorage<State>();
// The SDK itself logs some refresh errors. Capture only fixed diagnostic codes
// in this synthetic harness; this does NOT change production logging behavior.
console.error = () => { transportState.getStore()?.warnings.push("SANITIZED_SDK_ERROR"); };
console.warn = () => { transportState.getStore()?.warnings.push("SANITIZED_SDK_WARNING"); };
// Process-wide fail-closed transport. Auth requests are answered in memory only.
globalThis.fetch = async (input, init) => {
  const state = transportState.getStore();
  if (!state) return boundaryViolation("OFFLINE_NETWORK_BOUNDARY_VIOLATION");
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.origin !== origin) return boundaryViolation("OFFLINE_NETWORK_BOUNDARY_VIOLATION");
  const endpoint = url.pathname;
  state.calls.push(endpoint + (url.searchParams.get("grant_type") ? ":" + url.searchParams.get("grant_type") : ""));
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
  const denied = () => json({ code: "invalid_credentials", msg: privateMarker }, 400);
  if (state.scenario.providerFailure) throw new Error(privateMarker);
  if (endpoint === "/auth/v1/token") {
    const body = JSON.parse(String(init?.body || "{}"));
    const grant = url.searchParams.get("grant_type");
    if (grant === "password") {
      if (state.scenario.invalidCredentials || body.email !== syntheticEmail || body.password !== syntheticPassword) return denied();
    } else if (grant === "refresh_token") {
      if (state.scenario.refreshFailure || !state.refreshTokens.has(body.refresh_token)) return json({ code: "refresh_token_not_found", msg: privateMarker }, 400);
    } else return boundaryViolation("OFFLINE_UNEXPECTED_AUTH_ENDPOINT");
    return json(session(state));
  }
  if (endpoint === "/auth/v1/user") {
    const authorization = new Headers(init?.headers).get("authorization") || "";
    if (state.scenario.verificationFailure || !state.tokens.has(authorization.replace(/^Bearer /, ""))) return json({ code: "bad_jwt", msg: privateMarker }, 401);
    return json(user(state));
  }
  if (endpoint === "/auth/v1/logout") return state.scenario.logoutFailure ? json({ code: "unexpected_failure", msg: privateMarker }, 500) : new Response(null, { status: 204 });
  return boundaryViolation("OFFLINE_UNEXPECTED_AUTH_ENDPOINT");
};
// Any accidental driver/HTTP socket use fails before touching the network.
for (const [name, methods] of [["node:net", ["connect", "createConnection"]], ["node:tls", ["connect"]], ["node:http", ["request", "get"]], ["node:https", ["request", "get"]]] as const) {
  const transportModule = nodeRequire(name);
  for (const method of methods) transportModule[method] = () => boundaryViolation("OFFLINE_SOCKET_BOUNDARY_VIOLATION");
}
function user(state: State) {
  return { id: userId, aud: "authenticated", role: "authenticated", email: syntheticEmail,
    app_metadata: {}, user_metadata: { privateMarker, ...(state.scenario.largeSession ? { padding: "x".repeat(8000) } : {}) },
    created_at: now.toISOString(), is_anonymous: !!state.scenario.anonymous };
}
function session(state: State, expired = false) {
  const expiry = Math.floor(Date.now() / 1000) + (expired ? -3600 : 3600);
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = [encode({ alg: "HS256", typ: "JWT" }), encode({ sub: userId, exp: expiry, iat: Math.floor(Date.now()/1000), aud: "authenticated" }), Buffer.from("not-a-real-signature").toString("base64url")].join(".");
  const refresh = "synthetic-refresh-only";
  state.tokens.add(token); state.refreshTokens.add(refresh);
  return { access_token: token, refresh_token: refresh, token_type: "bearer", expires_in: expired ? -3600 : 3600, expires_at: expiry, user: user(state) };
}

export function createOfflineHarness(scenario: Scenario = {}) {
  const state: State = { scenario, calls: [], audit: [], warnings: [], tokens: new Set(), refreshTokens: new Set(), contextReads: 0 };
  const root = path.resolve(".");
  const modules = new Map<string, { exports: unknown }>();
  function load(file: string): unknown {
    const filename = path.resolve(root, file);
    if (!filename.startsWith(path.join(root, "src") + path.sep)) return boundaryViolation("OFFLINE_SOURCE_BOUNDARY_VIOLATION");
    if (/[/\\]db[/\\](?:connection|index|seed)\.ts$/.test(filename)) return boundaryViolation("OFFLINE_DB_BOUNDARY_VIOLATION");
    if (modules.has(filename)) return modules.get(filename)!.exports;
    const output = ts.transpileModule(readFileSync(filename, "utf8"), { fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    const loadedModule = { exports: {} }; modules.set(filename, loadedModule);
    const localRequire = (specifier: string): unknown => {
      if (specifier === "server-only") return {}; // Marker only, no production replacement.
      // Server guards only use redirect; avoid importing client Context
      // providers when this harness runs with React's server condition.
      if (specifier === "next/navigation") return { redirect: nodeRequire("next/dist/client/components/redirect").redirect };
      if (specifier === "@/lib/auth/repository" || (specifier === "./repository" && filename.endsWith("auth/server.ts"))) return { loadAuthorizationContext: context };
      if (specifier === "@/lib/auth/audit") return { recordSecurityEvent: async (_id: string, action: string) => {
        if (scenario.auditFailure) throw new Error(privateMarker); state.audit.push(action);
      } };
      if (specifier === "./environment" && filename.includes("supabase")) return {
        getSupabaseEnvironment: () => ({ url: origin, key: "sb_publishable_" + "synthetic".repeat(4) }),
      };
      if (specifier === "@/db" || specifier === "postgres" || specifier.startsWith("drizzle-orm")) return boundaryViolation("OFFLINE_DB_BOUNDARY_VIOLATION");
      if (specifier.startsWith("@/")) return load("src/" + specifier.slice(2) + ".ts");
      if (specifier.startsWith(".")) return load(path.relative(root, path.resolve(path.dirname(filename), specifier)) + ".ts");
      return nodeRequire(specifier);
    };
    const quietConsole = { ...console, warn: (...messages: unknown[]) => { state.warnings.push(messages.every(x=>typeof x==="string" && /^AUTH_[A-Z_]+$/.test(x)) ? String(messages[0]) : "SANITIZED_SDK_WARNING"); }, error: () => { state.warnings.push("SANITIZED_SDK_ERROR"); } };
    const run = vm.runInThisContext("(function(require,module,exports,console){" + output + "\n})", { filename });
    run(localRequire, loadedModule, loadedModule.exports, quietConsole);
    return loadedModule.exports;
  }
  const policy = load("src/lib/auth/policy.ts") as typeof import("../../../src/lib/auth/policy");
  const catalog = load("src/db/catalog.ts") as typeof import("../../../src/db/catalog");
  async function context(id: string): Promise<AuthorizationContext> {
    state.contextReads++;
    if (scenario.databaseFailure) throw new Error(privateMarker);
    const key = scenario.role || "SUPER_ADMIN";
    const definition = catalog.SYSTEM_ROLES.find(x=>x.key===key)!;
    const role: Role = { ...definition, id: roleId, isSystem: true, createdAt: now, updatedAt: now };
    const profile: Profile = { id: userId, roleId, fullName: "Synthetic Operator", username: "synthetic.operator", positionId: null,
      accountStatus: scenario.disabled ? "DISABLED" : "ACTIVE", lastLoginAt: null, createdAt: now, updatedAt: now };
    return policy.resolveContext(id, scenario.missingProfile ? null : profile, role, scenario.grants ?? catalog.DEFAULT_ROLE_PERMISSIONS[key], scenario.programs ?? []);
  }
  const actions = load("src/app/login/actions.ts") as typeof import("../../../src/app/login/actions");
  const guards = load("src/lib/auth/server.ts") as typeof import("../../../src/lib/auth/server");
  const proxy = load("src/lib/supabase/proxy.ts") as typeof import("../../../src/lib/supabase/proxy");
  const cookieOptions = load("src/lib/supabase/cookie-options.ts") as typeof import("../../../src/lib/supabase/cookie-options");
  const redirects = load("src/lib/auth/redirect.ts") as typeof import("../../../src/lib/auth/redirect");
  const cookieJar = new Map<string, string>();
  const runRequest = async <T>(phase: "action" | "render", pathname: string, callback: () => Promise<T>) => {
    const outgoing = new Headers();
    const incoming = new Headers({ cookie: [...cookieJar].map(([k,v])=>k+"="+v).join("; ") });
    const mutableCookies = new ResponseCookies(outgoing);
    for (const [name,value] of cookieJar) mutableCookies.set(name,value);
    const store = { type: "request", phase, url: { pathname, search: "" }, headers: incoming,
      cookies: RequestCookiesAdapter.seal(new RequestCookies(incoming)), mutableCookies,
      userspaceMutableCookies: mutableCookies, implicitTags: { tags: [], expirationsByCacheKind: new Map() }, rootParams: {}, resumeDataCache: null };
    store.userspaceMutableCookies = createCookiesWithMutableAccessCheck(store);
    if (scenario.cookieWriteFailure && phase === "action") {
      store.userspaceMutableCookies = new Proxy(store.userspaceMutableCookies!, { get(target, property) {
        if (property === "set") return () => { throw new Error(privateMarker); };
        return Reflect.get(target, property);
      } });
    }
    let result: T | undefined; let redirected: string | null = null;
    try { result = await transportState.run(state, () => workAsyncStorage.run({ route: pathname, isStaticGeneration: false }, () => workUnitAsyncStorage.run(store, callback))); }
    catch (error) { redirected = getURLFromRedirectError(error); if (!redirected) throw error; }
    if (phase === "action") {
      cookieJar.clear();
      for (const cookie of mutableCookies.getAll()) if (cookie.value && cookie.maxAge !== 0) cookieJar.set(cookie.name,cookie.value);
    }
    const cookies: Array<{ name: string; path?: string; sameSite?: string; secure?: boolean; maxAge?: number }> = mutableCookies.getAll().map((cookie: { name: string; path?: string; sameSite?: string; secure?: boolean; maxAge?: number }) => ({ name: cookie.name, path: cookie.path, sameSite: cookie.sameSite, secure: cookie.secure, maxAge: cookie.maxAge }));
    return { result, redirected, cookies };
  };
  return {
    state, policy, catalog, guards, actions, cookieJar, privateMarker, safeDestination: redirects.safeRedirect,
    runRequest,
    writeCookieDuringRender: () => runRequest("render","/login",async()=>{
      const store = await nodeRequire("next/headers").cookies();
      store.set("test-only-probe","synthetic");
    }),
    login: (next = "/dashboard", email = syntheticEmail, password = syntheticPassword) => {
      const form = new FormData(); form.set("email",email);form.set("password",password);form.set("next",next);
      return runRequest("action","/login",()=>actions.login({},form));
    },
    logout: () => runRequest("action","/dashboard",actions.logout),
    page: (href: string) => runRequest("render",href,()=>guards.requirePageAccess(href)),
    proxy: async (href: string) => {
      const request = new NextRequest("http://127.0.0.1:4318"+href, { headers: { cookie: [...cookieJar].map(([k,v])=>k+"="+v).join("; ") } });
      const response = await transportState.run(state,()=>proxy.updateSession(request));
      for (const cookie of response.cookies.getAll()) { if (!cookie.value || cookie.maxAge===0) cookieJar.delete(cookie.name); else cookieJar.set(cookie.name,cookie.value); }
      return response;
    },
    seedExpiredSession: () => cookieJar.set(cookieOptions.AUTH_COOKIE_NAME,"base64-"+Buffer.from(JSON.stringify(session(state,true))).toString("base64url")),
  };
}

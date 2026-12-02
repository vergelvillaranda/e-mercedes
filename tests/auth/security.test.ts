import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_KEYS, PROGRAM_KEYS, SYSTEM_ROLES, type SystemRoleKey } from "../../src/db/catalog";
import type { Profile, Role } from "../../src/db/types";
import { AccessError, assertPermission, assertProgramAccess, canPerformProgramOperation, hasAnyPermission, hasPermission, hasProgramAccess, resolveContext } from "../../src/lib/auth/policy";
import { safeRedirect } from "../../src/lib/auth/redirect";
import { protectedRoutes } from "../../src/lib/auth/routes";
import { navigationItems } from "../../src/config/navigation";
import { readSupabaseEnvironment, SupabaseConfigurationError } from "../../src/lib/supabase/environment";
import { authCookieOptions, isAuthCookie } from "../../src/lib/supabase/cookie-options";
import { loginSchema } from "../../src/lib/auth/validation";
import { safeAuthFetch } from "../../src/lib/supabase/safe-fetch";

const id = "00000000-0000-4000-8000-000000000001";
const roleId = "00000000-0000-4000-8000-000000000002";
const now = new Date(0);
const profile: Profile = { id, roleId, fullName: "Test Operator", username: "test.operator", positionId: null,
  accountStatus: "ACTIVE", lastLoginAt: null, createdAt: now, updatedAt: now };
function role(key: SystemRoleKey): Role {
  const definition = SYSTEM_ROLES.find((entry) => entry.key === key)!;
  return { ...definition, id: roleId, isSystem: true, createdAt: now, updatedAt: now };
}
function context(key: SystemRoleKey = "STAFF", grants: readonly string[] = DEFAULT_ROLE_PERMISSIONS[key], programs: readonly string[] = []) {
  return resolveContext(id, profile, role(key), grants, programs);
}

test("redirect allows only exact registered internal application paths", () => {
  for (const href of Object.keys(protectedRoutes)) assert.equal(safeRedirect(href), href);
});
test("external, encoded, query, traversal and protocol-relative redirects fail closed", () => {
  for (const input of ["https://example.invalid", "//example.invalid", "\\\\example.invalid", "/\\example.invalid", "/%2f%2fexample.invalid",
    "/dashboard?next=https://example.invalid", "/dashboard#fragment", "/dashboard/../login", "/login", "/access-denied", " /reports", "/reports\n", ["/reports"], null, undefined]) {
    assert.equal(safeRedirect(input), "/dashboard");
  }
});
test("permission resolution uses actual grants, deduplicates, and ignores unknown vocabulary", () => {
  assert.deepEqual(context("STAFF", ["tupad.view", "tupad.view", "invented.admin"]).permissions, ["tupad.view"]);
  assert.deepEqual(context("SUPER_ADMIN", []).permissions, []);
  assert.equal(hasPermission(context("SUPER_ADMIN", []), "users.assign_role"), false);
});
test("missing permissions and empty any-permission lists deny access", () => {
  const current = context("STAFF", ["dashboard.view"]);
  assert.equal(hasAnyPermission(current, []), false);
  assert.equal(hasAnyPermission(current, ["settings.manage", "dashboard.view"]), true);
  assert.throws(() => assertPermission(current, "users.create"), AccessError);
});
test("missing, disabled, identity-mismatched and unknown/non-system roles fail closed", () => {
  const rejected = [
    () => resolveContext(id, null, role("STAFF"), [], []),
    () => resolveContext(id, { ...profile, accountStatus: "DISABLED" }, role("STAFF"), [], []),
    () => resolveContext("different", profile, role("STAFF"), [], []),
    () => resolveContext(id, { ...profile, roleId: "different" }, role("STAFF"), [], []),
    () => resolveContext(id, profile, { ...role("STAFF"), key: "CUSTOM" }, [], []),
    () => resolveContext(id, profile, { ...role("STAFF"), isSystem: false }, [], []),
  ];
  rejected.forEach((run) => assert.throws(run, AccessError));
});
test("program operations require BOTH matching-resource permission and assignment", () => {
  assert.equal(canPerformProgramOperation(context("STAFF", ["tupad.update"]), "TUPAD", "tupad.update"), false);
  const assigned = context("STAFF", ["tupad.update", "spes.update"], ["TUPAD", "TUPAD", "UNKNOWN"]);
  assert.deepEqual(assigned.programs, ["TUPAD"]);
  assert.equal(canPerformProgramOperation(assigned, "TUPAD", "tupad.update"), true);
  assert.equal(canPerformProgramOperation(assigned, "SPES", "spes.update"), false);
  assert.equal(canPerformProgramOperation(assigned, "TUPAD", "spes.update"), false);
  assert.throws(() => assertProgramAccess(assigned, "SPES", "spes.update"), AccessError);
});
test("only SUPER_ADMIN bypasses assignment, never missing operation grants", () => {
  for (const key of ["ADMIN", "STAFF", "ENCODER", "VIEWER"] as const) {
    assert.equal(hasProgramAccess(context(key), "TUPAD"), false);
  }
  assert.equal(hasProgramAccess(context("SUPER_ADMIN"), "TUPAD"), true);
  assert.equal(canPerformProgramOperation(context("SUPER_ADMIN", []), "TUPAD", "tupad.update"), false);
});
test("canonical conservative role boundaries hold with assignments", () => {
  assert.equal(hasPermission(context("ADMIN"), "users.assign_role"), false);
  assert.equal(hasPermission(context("ADMIN"), "settings.manage"), false);
  assert.equal(hasPermission(context("STAFF"), "tupad.export"), false);
  assert.equal(hasPermission(context("ENCODER"), "tupad.archive"), false);
  assert.equal(hasPermission(context("VIEWER"), "reports.generate"), false);
  assert.equal(canPerformProgramOperation(context("VIEWER", DEFAULT_ROLE_PERMISSIONS.VIEWER, ["TUPAD"]), "TUPAD", "tupad.view"), true);
});
test("context exposes minimized identity, not tokens or provider metadata", () => {
  const current = context();
  assert.deepEqual(current.user, { id });
  assert.deepEqual(Object.keys(current.profile).sort(), ["accountStatus", "fullName", "id", "roleId", "username"]);
  assert.equal(JSON.stringify(current).includes("password"), false);
});
test("all navigation routes use canonical rules; every program has a scope", () => {
  // Historical and SPES leaf directories are guarded routes, not sidebar items.
  assert.equal(navigationItems.length + 5, Object.keys(protectedRoutes).length);
  for (const item of navigationItems) {
    assert.equal(item.requiredPermission, protectedRoutes[item.href]?.permission);
    assert.ok(PERMISSION_KEYS.includes(protectedRoutes[item.href].permission));
  }
  const scopes=Object.values(protectedRoutes).flatMap((rule) => rule.program ? [rule.program] : []);
  assert.deepEqual([...new Set(scopes)].sort(), [...PROGRAM_KEYS].sort());
  for(const program of PROGRAM_KEYS)assert.equal(scopes.filter(scope=>scope===program).length,program==="TUPAD"?4:program==="SPES"?3:1);
  for(const destination of ["beneficiaries","applicants"])assert.deepEqual(protectedRoutes[`/programs/tupad/${destination}`],{permission:"tupad.view",program:"TUPAD"});
  for(const destination of ["beneficiaries","applicants"])assert.deepEqual(protectedRoutes[`/programs/spes/${destination}`],{permission:"spes.view",program:"SPES"});
  assert.deepEqual(protectedRoutes["/programs/tupad/historical"],{permission:"tupad.view",program:"TUPAD"});
});
test("every protected page retains its leaf authorization boundary", () => {
  const walk = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(`${directory}/${entry.name}`) : entry.name === "page.tsx" ? [`${directory}/${entry.name}`] : []);
  const pages = walk("src/app/(workspace)");
  // Profile is an ACTIVE-self page, not an administrative permission/grant.
  assert.equal(pages.length, Object.keys(protectedRoutes).length + 1);
  for (const page of pages) {
    const source = readFileSync(page, "utf8");
    if (page === "src/app/(workspace)/profile/page.tsx") {
      assert.match(source, /await requirePageAccess\(\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <ProfileWorkspace"));
    } else if (page === "src/app/(workspace)/administration/users/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/administration\/users"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <UsersWorkspace"));
    } else if (page === "src/app/(workspace)/administration/settings/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/administration\/settings"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <SettingsWorkspace"));
    } else if (page === "src/app/(workspace)/dashboard/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/dashboard"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <DashboardWorkspace"));
    } else if (page === "src/app/(workspace)/reports/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/reports"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <ReportsWorkspace"));
    } else if (page === "src/app/(workspace)/search/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/search"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <SearchWorkspace"));
    } else if (page === "src/app/(workspace)/calendar/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/calendar"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <CalendarWorkspace"));
    } else if (page === "src/app/(workspace)/programs/tupad/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/programs\/tupad"\)/);
      assert.ok(source.includes('"/programs/tupad/beneficiaries"'));
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf('redirect('));
      assert.doesNotMatch(source,/return <TupadWorkspace|TUPAD_DEMO_RECORDS/);
    } else if (/\/programs\/tupad\/(beneficiaries|applicants)\/page.tsx$/.test(page)) {
      const destination=page.includes("/beneficiaries/")?"beneficiaries":"applicants";
      assert.ok(source.includes(`await requirePageAccess("/programs/tupad/${destination}")`));
      assert.ok(source.indexOf("await requirePageAccess")<source.indexOf("return <TupadManagementWorkspace"));
    } else if (page === "src/app/(workspace)/programs/tupad/historical/page.tsx") {
      assert.match(source,/await requirePageAccess\("\/programs\/tupad\/historical"\)/);
    } else if (/\/programs\/spes\/(beneficiaries|applicants)\/page.tsx$/.test(page)) {
      assert.match(source,/loadSpesDirectory\("(?:Applicants|Beneficiaries)"/);
      assert.ok(readFileSync("src/features/spes/persistence/live.server.ts","utf8").includes('await requirePageAccess(`/programs/spes/${directory.toLowerCase()}`)'));
    } else if (page === "src/app/(workspace)/programs/spes/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/programs\/spes"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf('redirect('));
    } else if (page === "src/app/(workspace)/programs/livelihood/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/programs\/livelihood"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <LivelihoodWorkspace"));
    } else if (page === "src/app/(workspace)/programs/ofw/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/programs\/ofw"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <OfwWorkspace"));
    } else if (page === "src/app/(workspace)/arta/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/arta"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <ArtaWorkspace"));
    } else if (page === "src/app/(workspace)/gip/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/gip"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <GipWorkspace"));
    } else if (page === "src/app/(workspace)/cdsp/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/cdsp"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <CdspWorkspace"));
    } else if (page === "src/app/(workspace)/job-referrals/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/job-referrals"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <JobReferralWorkspace"));
    } else if (page === "src/app/(workspace)/job-seekers/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/job-seekers"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <JobSeekerWorkspace"));
    } else if (page === "src/app/(workspace)/programs/tesda/page.tsx") {
      assert.match(source, /await requirePageAccess\("\/programs\/tesda"\)/);
      assert.ok(source.indexOf("await requirePageAccess") < source.indexOf("return <TesdaWorkspace"));
    } else assert.match(source, /<ModulePlaceholder href=/);
  }
  assert.match(readFileSync("src/components/layout/module-placeholder.tsx", "utf8"), /await requirePageAccess\(href\)/);
});

const publicConfiguration = { NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.invalid", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: `sb_publishable_${"x".repeat(24)}` };
test("environment accepts public publishable configuration and local nonproduction", () => {
  assert.equal(readSupabaseEnvironment(publicConfiguration).url, "https://auth.example.invalid");
  assert.equal(readSupabaseEnvironment({ ...publicConfiguration, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" }).url, "http://127.0.0.1:54321");
});
test("environment rejects missing, secret, HTTP, credential-bearing and query URLs without reflecting values", () => {
  for (const config of [{}, { ...publicConfiguration, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: `sb_secret_${"x".repeat(24)}` },
    { ...publicConfiguration, NEXT_PUBLIC_SUPABASE_URL: "http://auth.example.invalid" },
    { ...publicConfiguration, NEXT_PUBLIC_SUPABASE_URL: "https://operator:private@auth.example.invalid" },
    { ...publicConfiguration, NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.invalid?secret=private" },
    { ...publicConfiguration, NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321", NODE_ENV: "production" }]) {
    assert.throws(() => readSupabaseEnvironment(config), (error: unknown) => error instanceof SupabaseConfigurationError && error.message === "Supabase authentication configuration is invalid.");
  }
});
test("login validation does not trim or echo passwords", () => {
  const parsed = loginSchema.parse({ email: "operator@example.invalid", password: " synthetic test input " });
  assert.equal(parsed.password, " synthetic test input ");
  assert.equal(loginSchema.safeParse({ email: "invalid", password: "" }).success, false);
  assert.equal(loginSchema.safeParse({ email: "operator@example.invalid", password: "x".repeat(1025) }).success, false);
});
test("cookie cleanup recognizes chunks but leaves unrelated cookies intact", () => {
  assert.equal(authCookieOptions.sameSite, "lax");
  for (const name of ["e-peso-auth", "e-peso-auth.0", "e-peso-auth.1", "e-peso-auth-code-verifier"]) assert.ok(isAuthCookie(name));
  for (const name of ["e-peso-auth-attacker", "theme", "unrelated"]) assert.equal(isAuthCookie(name), false);
});
test("Auth network exception strips underlying URL and cause", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("synthetic confidential provider detail"); };
  try { await assert.rejects(safeAuthFetch("https://auth.example.invalid"), (error: unknown) => error instanceof Error && error.message === "Authentication network request failed." && !error.cause); }
  finally { globalThis.fetch = originalFetch; }
});

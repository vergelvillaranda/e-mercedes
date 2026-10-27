import "server-only";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type postgres from "postgres";
import { z } from "zod";
import { tupadListQuery } from "./read-model";
import type { DisposableTupadTarget } from "./restricted-catalog";

/** Proposed contract ONLY. Existing SQL gates, migrations and pages unchanged.
 * The local gateway models PostgREST's trust boundary; it is NOT PostgREST or
 * hosted Supabase coverage, nor an approved production credential arrangement. */
export const TUPAD_JWT_READ_CONTRACT = Object.freeze({
  status: "PROPOSED_LOCAL_ONLY",
  replaces: {
    applicationSqlLogin: "Employee JWT + narrow authenticated RPC; no SQL credentials or privileged key in the Next.js read adapter.",
    exactReadGroupMembership: "Not applicable to an HTTP caller. A trusted JWT-verifying gateway alone may assume the NOLOGIN API role.",
    directNineTableMatrix: "No table grants to the API identity; a NOLOGIN, non-owner, NOBYPASSRLS helper gets only the authorization/projection SELECT columns it needs.",
    runtimeOwnership: "No employee SQL owner. The private NOLOGIN principal owns reviewed functions only, never application tables or large objects; no BYPASSRLS or writable data grants.",
    noEffectiveTempAndPublicExceptions: "Not asserted for managed gateway/API roles. PUBLIC/TEMP/large-object capabilities remain; arbitrary SQL and native function endpoints must not be exposed.",
  },
  mandatory: ["Verified signature, pinned algorithm/key/issuer/audience, expiry and UUID subject; no client actor or authority claims",
    "ACTIVE + actual database tupad.view grant + TUPAD assignment (existing SUPER_ADMIN assignment exception only)",
    "Private app/helper schemas absent from API exposure; invoker-only RPC surface, no direct table rights, bounded SELECT projections and RLS",
    "No writes, auth/audit changes, maintenance/service-key fallback, hosted activation or implicit contract approval",
    "Hosted target/TLS verification and independent review of API exposure/default grants before any future binding"],
  limitations: ["A compromised trusted gateway/its SQL credential can impersonate identities. GUCs alone are not authentication.",
    "Offline JWT verification does not establish logout revocation, real Auth, PostgREST or pooler equivalence.",
    "Signed synthetic ES256 tokens only; current hosted signing-key compatibility remains unverified."],
});

export const JWT_FIXTURE_ISSUER = "https://epeso-jwt-fixture.invalid/auth/v1";
export const JWT_FIXTURE_GATEWAY = "epeso_jwt_gateway_fixture";
export const jwtReadQuery = tupadListQuery.pick({ directory: true, search: true, page: true, pageSize: true })
  .extend({ id: z.uuid().optional() }).strict()
  .refine(value => !value.id || (value.page === 1 && value.search === ""), "Detail queries cannot combine search or pagination.");
const publicKeySchema = z.object({ kty: z.literal("EC"), crv: z.literal("P-256"), x: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  y: z.string().regex(/^[A-Za-z0-9_-]{43}$/), kid: z.string().min(1).max(120), alg: z.literal("ES256"), use: z.literal("sig"),
  key_ops: z.array(z.literal("verify")).length(1).default(["verify"]) }).strict();
const rowSchema = z.object({ id: z.uuid(), tupadId: z.string().max(120).nullable(), fullName: z.string().max(600),
  year: z.number().int().min(1900).max(9999), batchId: z.uuid(), batchLabel: z.string().max(120),
  category: z.enum(["Beneficiaries", "Applicants"]), applicationDecision: z.enum(["Pending Review", "Approved", "Not Approved"]).nullable(),
  workflowStatus: z.enum(["Pending", "Approved", "Released", "Completed"]).nullable(),
  participationKind: z.enum(["MANUAL_ENTRY", "PAYROLL_WORKSHEET", "DIDNT_WORK", "HISTORICAL_REGISTRY"]), version: z.number().int().positive() }).strict();
const responseSchema = z.object({ rows: z.array(rowSchema).max(50), total: z.number().int().nonnegative(),
  page: z.number().int().positive(), pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]) }).strict();
type ReadResult = { ok: true; data: z.infer<typeof responseSchema> } | { ok: false; error: "denied" | "validation" | "not_found" | "unavailable" };
const deny = () => { throw new Error("JWT_IDENTITY_DENIED"); };

/** Trusted fixture JWKS comes from the operator/test, NEVER from a request.
 * SDK verifies signatures; all network fallback (including HS256) is refused.
 * Identity is extracted only after verification. Extra role/permission/user
 * metadata claims are intentionally NOT transferred into SQL authorization. */
export function createLocalJwtVerifier(publicKey: unknown) {
  const key = publicKeySchema.parse(publicKey);
  const sdk = createClient("https://epeso-jwt-fixture.invalid", "synthetic-publishable-not-a-secret", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "epeso-jwt-prototype-" + randomUUID() },
    global: { fetch: async () => { throw new Error("ISOLATED_AUTH_NETWORK_REFUSED"); } },
  });
  return async (authorization: unknown) => {
    try {
      if (typeof authorization !== "string" || authorization.length > 8192 || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization)) return deny();
      const token = authorization.slice(7);
      // Unverified header is used ONLY to reject unsupported algorithms/keys;
      // it never supplies a key URL or establishes authenticated identity.
      const header = z.object({ alg: z.literal("ES256"), kid: z.literal(key.kid), typ: z.literal("JWT") }).strict()
        .safeParse(JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")));
      if (!header.success) return deny();
      const result = await sdk.auth.getClaims(token, { jwks: { keys: [key] } });
      if (result.error || !result.data) return deny();
      const claims = z.object({ sub: z.uuid(), iss: z.literal(JWT_FIXTURE_ISSUER), aud: z.literal("authenticated"), role: z.literal("authenticated"),
        exp: z.number().int().positive(), iat: z.number().int().positive(), nbf: z.number().int().optional(), is_anonymous: z.literal(false).optional() }).safeParse(result.data.claims);
      if (!claims.success) return deny();
      const now = Math.floor(Date.now() / 1000), c = claims.data;
      if (c.exp <= now || c.iat > now || c.exp <= c.iat || (c.nbf !== undefined && c.nbf > now)) return deny();
      return { sub: c.sub, iss: c.iss, aud: c.aud, role: c.role, exp: c.exp };
    } catch { return deny(); }
  };
}

/** LOCAL model of a verified RPC gateway; not a production Next.js SQL login.
 * Only this function installs transaction-local claims AFTER crypto verification.
 * Never accepts a verified-user callback, arbitrary SQL, headers object or GUC.
 * PostgREST must independently verify the SAME JWT in a future real deployment. */
export function createIsolatedJwtReadPrototype({ client, target, publicKey }: {
  client: postgres.Sql; target: DisposableTupadTarget; publicKey: unknown;
}) {
  const verify = createLocalJwtVerifier(publicKey);
  return { async read(authorization: unknown, input: unknown): Promise<ReadResult> {
    let identity: Awaited<ReturnType<typeof verify>>;
    try { identity = await verify(authorization); } catch { return { ok: false, error: "denied" }; }
    const parsed = jwtReadQuery.safeParse(input); if (!parsed.success) return { ok: false, error: "validation" };
    try {
      if (target.kind !== "disposable" || !/^t3_fixture_[a-f0-9]{10}$/.test(target.database) || target.role !== JWT_FIXTURE_GATEWAY
        || !/^\/tmp\/e-peso-t3\.[A-Za-z0-9]+\/socket$/.test(target.socket) || client.options.user !== target.role
        || client.options.database !== target.database || client.options.path !== target.socket + "/.s.PGSQL.5432" || client.options.ssl !== false || client.options.prepare !== false) throw new Error();
      const data = await client.begin("ISOLATION LEVEL REPEATABLE READ READ ONLY", async tx => {
        const [actual] = await tx`SELECT current_database() AS database,current_user AS role,session_user AS login,inet_server_addr() IS NULL AS local,
          current_setting('cluster_name') AS marker,current_setting('listen_addresses') AS listen,current_setting('server_version_num')::int AS version`;
        if (actual.database !== target.database || actual.role !== target.role || actual.login !== target.role || !actual.local || actual.listen !== ""
          || actual.marker !== "epeso_t3_disposable" || Math.floor(actual.version / 10000) !== 17) throw new Error();
        const [boundary] = await tx`SELECT
          (SELECT count(*)=3 AND bool_and(NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit)
            AND rolcanlogin=(rolname='epeso_jwt_gateway_fixture')) FROM pg_roles
            WHERE rolname IN('epeso_jwt_gateway_fixture','epeso_jwt_reader_fixture','authenticated')) AS roles,
          (SELECT count(*)=1 AND bool_and(parent.rolname='authenticated' AND child.rolname='epeso_jwt_gateway_fixture'
            AND NOT m.admin_option AND NOT m.inherit_option AND m.set_option) FROM pg_auth_members m
            JOIN pg_roles parent ON parent.oid=m.roleid JOIN pg_roles child ON child.oid=m.member
            WHERE parent.rolname IN('epeso_jwt_gateway_fixture','epeso_jwt_reader_fixture','authenticated')
              OR child.rolname IN('epeso_jwt_gateway_fixture','epeso_jwt_reader_fixture','authenticated')) AS membership,
          NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('epeso_jwt_gateway_fixture','authenticated','anon','service_role')
            AND has_schema_privilege(oid,'app','USAGE,CREATE')) AS private_schema,
          NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='epeso_tupad_api_fixture' AND p.prosecdef) AS invoker_only_api,
          (SELECT count(*)=2 AND bool_and(pg_get_userbyid(p.proowner)='epeso_jwt_reader_fixture'
            AND p.prosecdef=(n.nspname='epeso_tupad_rpc_private_fixture') AND p.provolatile='s'
            AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('service_role',p.oid,'EXECUTE'))
            FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.proname='read_directory'
            AND n.nspname IN('epeso_tupad_api_fixture','epeso_tupad_rpc_private_fixture')) AS functions,
          (SELECT count(*)=3 AND bool_and(c.relrowsecurity AND pg_get_userbyid(c.relowner)<>'epeso_jwt_reader_fixture')
            FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='app'
            AND c.relname IN('tupad_records','tupad_people','tupad_batches')) AS rls`;
        if (!boundary || Object.values(boundary).some(value => value !== true)) throw new Error();
        await tx.unsafe("SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='1s'; SET LOCAL ROLE authenticated");
        await tx`SELECT set_config('request.jwt.claims',${JSON.stringify(identity)},true)`;
        const [result] = await tx`SELECT epeso_tupad_api_fixture.read_directory(${tx.json(parsed.data)}::jsonb) AS data`;
        return responseSchema.parse(result.data);
      });
      if (parsed.data.id && data.rows.length === 0) return { ok: false, error: "not_found" };
      return { ok: true, data };
    } catch (error) {
      const code = (error as { code?: string })?.code;
      return { ok: false, error: code === "42501" ? "denied" : code === "22023" ? "validation" : "unavailable" };
    }
  } };
}

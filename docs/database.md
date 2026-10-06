# Database foundation — Prompt 04

This phase defines storage, migrations and bootstrap data only. It does not
authenticate requests, enforce permissions, implement audit writers, or expose
database endpoints. The shell remains public and must not receive real records.

## Identity and tables

All seven application tables live in the private PostgreSQL `app` schema.
Keep `app` and the migration journal schema `drizzle` **out of Supabase's exposed
schemas**. The guard migration revokes schema, table and function privileges
from PUBLIC and Supabase's `anon`, `authenticated` and `service_role` roles.
No browser/API database access is granted. Administrative SQL access is separate
from the Supabase service-role API key.

| Table                      | Responsibility / integrity                                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`                 | PK equals `auth.users.id`; unique canonical username, full name, role, optional controlled position, account status, last login        |
| `roles`                    | UUID, unique stable key, label, description, `is_system`                                                                               |
| `permissions`              | UUID, unique `resource.action` key, description                                                                                        |
| `role_permissions`         | Composite PK `(role_id, permission_id)`; no duplicate grants                                                                           |
| `positions`                | Small office-approved lookup: UUID, unique key, label, active flag                                                                     |
| `user_program_assignments` | Composite PK `(user_id, program_key)`; ten typed, checked program keys                                                                 |
| `audit_logs`               | UUID, explicit USER/SYSTEM actor, action, polymorphic entity reference, JSONB snapshots/metadata, inet IP, user agent, event timestamp |

Supabase owns `auth.users` and all credentials. `src/db/auth-identity.ts` is
only a minimal external FK reference; it is intentionally NOT exported through
the Drizzle schema entry point. Never widen the schema glob to include it.
Migrations must not create/alter/drop Supabase-owned auth objects. An existing
Supabase Auth schema is a migration prerequisite; bare PostgreSQL alone is not
sufficient without that identity infrastructure.

Profile IDs have no generated default. Other entities use PostgreSQL UUIDs and
`gen_random_uuid()`. Profiles default to DISABLED (fail closed for later
provisioning). Username storage requires 3–64 lowercase ASCII characters:
letters, digits, dot, underscore, hyphen, starting with a letter/digit. Future
login must normalize username and securely integrate Supabase Auth, without
publicly disclosing a username-to-email lookup. No authentication workaround
is provided here.

Email belongs to Supabase Auth and is not copied into profiles; its credential
identity/uniqueness stays under Auth's control. Phone/photo fields are deferred
until there is a real requirement. `last_login_at` is nullable and may only be
updated by a future trusted authentication flow. Positions are an optional FK,
not free text or an incomplete employee list. No positions are seeded: office
approval is needed before inserting controlled definitions.

## Constraints, timestamps and indexes

Physical identifiers are snake_case; Drizzle properties are camelCase. All
timestamps are `timestamptz`, represented as Date values. Connections use UTC;
display Philippine time in the presentation layer. Mutable definitions and
profiles have database-maintained `updated_at` triggers, which also cover
direct SQL updates. Join rows and audit events have only `created_at`.

Auth → profile, profile → role/position, and audit → actor use RESTRICT on
delete: no auth deletion silently destroys the application identity or audit
history. Accounts should be disabled, not deleted. FK protection intentionally
means Supabase Auth user deletion can fail until an explicit retention/privacy
workflow is designed. Profiles can still be deleted without audit references
by a privileged operator; this is not an ordinary user workflow.

Role/permission joins cascade when their definition is explicitly removed;
program assignments cascade on profile deletion. These are dependent grants,
not records or audit history. System-role rows cannot be deleted or have their
ID/key/system marker changed through normal UPDATE/DELETE; a TRUNCATE guard
also prevents bypass. This is an integrity guard, not RBAC.

Unique constraints provide username/role-key/permission-key/position-key
indexes; do not duplicate them. Composite PKs cover user-first and role-first
lookups. Additional indexes cover profile role/position FKs, reverse permission
grants, program-first assignments, and audit feeds by time, actor/time and
entity/type/time. No standalone account-status/action index, JSONB GIN index,
or full-name index is added without a measured query need.

`account_status` is the only PostgreSQL enum (ACTIVE, DISABLED). Program keys
are typed text with a CHECK built from the ten central constants; changes
require a reviewed migration. Permission and audit-action keys use typed text
plus format checks rather than enum DDL on every vocabulary change. The
database accepts future syntactically valid action keys; the application must
use the central typed vocabulary and validate trusted audit writes.

## Roles, grants and seed

`src/db/catalog.ts` is the canonical database vocabulary: five system roles,
64 permissions and ten program keys. Permission resources use underscores
(`job_seekers`, `job_referrals`), `search.use`, and `audit.view`.
The shell's older navigation metadata (`search.view`, `job-seekers.view`,
`job-referrals.view`, `audit-logs.view`) is NOT access control; align it with
this catalog in Prompt 06 without renaming routes or changing the UI.

Defaults apply **only when a role is first inserted by the seed**:

| Role        | Bootstrap grant intent                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| SUPER_ADMIN | All catalog permissions                                                                                                      |
| ADMIN       | All program operations, calendar management, reports, user directory and audit viewing; no user mutations or settings powers |
| STAFF       | Assigned-program view/create/update/archive/restore, basic workspace views and report view/generate; no import/export        |
| ENCODER     | Assigned-program view/create/update and basic workspace views                                                                |
| VIEWER      | Assigned-program views, basic workspace views/search and report viewing; no generation/export                                |

These definitions do not grant access by themselves. Roles do not replace
program assignments. Seeds never assign a role/program to any user, create Auth
identities or citizen/employee data, or provision a password.

The seed runs in one transaction under a transaction-scoped advisory lock.
Role and permission definitions insert on unique-key conflict DO NOTHING;
grants are inserted only for newly created roles. A second run creates no
duplicates, does not overwrite customized labels/descriptions, and does not
restore deliberately revoked grants. New permission definitions are inserted,
but existing roles (including SUPER_ADMIN) need a reviewed grant migration.
Existing custom roles or system-key collisions are not silently overwritten:
the operator must review them. Do not run the seed automatically on app boot
or every deployment as a security-reconciliation mechanism.

Future authorization must check verified identity, an existing ACTIVE profile,
role permissions, program assignment where relevant, and database/RLS scope.
Prompt 06/user management must transactionally protect the last active Super
Admin, prevent self-removal of critical access, and forbid ordinary admins from
promoting themselves or editing reserved grants. No such service exists yet.

## Audit and archive rules

USER events require a profile actor; SYSTEM events require a null actor and
an explicit SYSTEM marker. That is for legitimate jobs/maintenance, not a way
to hide human activity. Future writers must derive the actor from verified
server context, never accept it blindly from request input.

Audit has no `updated_at`. Database triggers reject UPDATE, DELETE and TRUNCATE.
This protects against ordinary DML, not a database owner/superuser who can
disable triggers or drop tables. Future runtime DB grants must allow only
necessary SELECT/INSERT on audit and forbid audit DDL. Retention, backup,
tamper-evidence, export and legally reviewed erasure require a separate design.

`entity_type` is a stable lowercase machine key; `entity_id` is text, generally
the canonical UUID string, but can support a future report/batch key. It is
nullable for events without one entity (e.g. a system-wide export). No
polymorphic FK exists, so future writers are responsible for valid references;
historical events survive entity archival.

JSONB old/new values and metadata must be explicitly allowlisted. NEVER audit
passwords, authentication/session tokens, private keys, DB credentials, or
whole unreviewed request/record objects. Minimize duplicated citizen PII.
IPs and user-agent information also require a retention/access review.

Future business tables generally use nullable `archived_at timestamptz` and
`archived_by uuid REFERENCES app.profiles(id) ON DELETE RESTRICT`, with both
set/cleared together for human-operated archive/restore. Normal reads exclude
archived rows; restoring clears both fields and appends an audit event. No
ordinary hard-delete/reset workflow. No archive fields on definitions, grants
or audit events. Background archival needs an explicit system-actor design.
No program records, generic records table or people master table exists; a
shared people model is a future option after examining actual datasets.

## Connections, environment and workflow

Use separate Supabase projects/credentials for development, preview/tests and
production; historical data makes even development non-disposable. Never
point preview at production or wipe data as part of a migration/seed.

Copy names from `.env.example` into untracked `.env.local` or deployment secret
storage. No credentials are checked in. Needed now:

- `DATABASE_URL`: server-only runtime PostgreSQL URL. A transaction pooler is
  supported for serverless; session/direct connections also work.
- `DATABASE_MIGRATION_URL`: separate administrative direct/session-pooler URL
  for migration/seed/Studio; no fallback to the runtime URL. Confirm the target
  project/environment and take an appropriate backup before running writes.
- `DATABASE_SSL_CA`: optional PEM CA from Supabase if Node's trust store does
  not trust its certificate. Keep TLS verification enabled. Percent-encode
  credentials in URLs. Only `sslmode` is supported as a URL query parameter;
  omitted means verified TLS, `verify-full` is explicit verified TLS. Use
  `sslmode=disable` only for a non-production loopback local database.

Supabase public URL/publishable key and server-only service-role key are reserved
for Prompt 05, unused here. The service-role key is NOT a PostgreSQL URL.

Next loads runtime env automatically. CLI commands use Next's `@next/env`
loader with quiet logging, development mode unless NODE_ENV=production, and
Next's test-mode semantics (no `.env.local` for NODE_ENV=test). Inject actual
production secrets explicitly; do not assume `.env.local` is a production
database. Generation/checking need no connection, even if malformed DB values
are present. Maintenance validation fails with a redacted configuration error.

```bash
npm run db:generate -- --name=describe_change  # schema diff, no DB access
npm run db:check                             # migration metadata consistency
npm run test:db                              # offline invariant tests
npm run db:migrate                          # explicit operator write
npm run db:seed                             # explicit bootstrap write
npm run db:studio                           # localhost-only GUI; can edit data
```

Review generated SQL and snapshots; commit `drizzle/*.sql` and `drizzle/meta`.
Use custom migrations for triggers/privileges that Drizzle snapshots do not
model. Never edit an already-applied migration; add another. Never use push
as a production substitute. Run one migration operator at a time (no automatic
startup migration); Drizzle tracks application in private
`drizzle.__drizzle_migrations`. Apply BOTH foundation and guard migrations
before seeding. Scripts close connections on success/failure and suppress raw
driver errors, SQL parameters and URLs. `db:check` is structural, not a live
SQL execution test. Offline tests do not prove live seed idempotency or grants.

`src/db/index.ts` exports lazy `getDatabase()` for future repositories. It is
marked `server-only`; importing it into a Client Component is a build error.
No env access/connection is created at import or during this placeholder UI's
build. Node runtime only, not Edge. Production uses a module singleton and
development caches the connection globally across HMR. Postgres.js creates
sockets only on query, capped at one per process/warm instance, with prepared
statements and pipelining disabled for transaction-pooler compatibility,
10-second connect timeout, 20-second idle timeout and 30-minute max lifetime.
No query/notice logging. Size pools across total server instances, not requests.

CLI scripts run with the `react-server` resolution condition so the installed
`server-only` marker permits trusted Node maintenance, not ordinary client
imports. Do not use that flag to disguise client code. Schema/catalog and pure
environment validation are shared with offline tools; only guarded server/CLI
entry points supply secret environment values. Inferred row/insert types in
`src/db/types.ts` are for repositories; UI gets minimized feature-specific DTOs.

Future flow: Server Action/Route Handler/page → server-only service/repository
→ Drizzle → PostgreSQL. No arbitrary queries in UI components. Validate inputs,
authenticate/authorize each operation and return minimal DTOs. Handle errors
on the server; use redacted structured logging and translate errors to safe
user messages. Never expose raw PostgreSQL errors, queries, URLs or credentials.

## RLS and deployment gate

No RLS policies or application authorization are implemented. RLS enablement
is deliberately deferred: private/unexposed schema plus revoked browser-role
privileges is the interim boundary, not an assertion that the app is secure.
Audit all seven tables and future business tables with Prompts 05–06. Decide
how verified JWT identity reaches DB queries; owner/BYPASSRLS connections do
not magically enforce JWT-based policies. Provision least-privilege runtime
DB credentials (no DDL/migration privileges, no audit UPDATE/DELETE/TRUNCATE)
and review RLS, actor integrity, grants and program scope before adding data.

Future migrations creating tables/functions must explicitly revoke unwanted
privileges. Schema-local default revokes cannot override globally inherited
default grants in PostgreSQL; do not change Supabase-wide defaults here.
Never grant browser roles schema USAGE/expose `app` before a reviewed RLS design.
Trusted DB operators remain privileged, and identity has not been integrated
into the public shell. No records may be connected to UI endpoints yet.

References: [Supabase identity profiles](https://supabase.com/docs/guides/auth/managing-user-data),
[connections and pooling](https://supabase.com/docs/guides/database/connecting-to-postgres),
[API exposure](https://supabase.com/docs/guides/api/securing-your-api), and
[Drizzle migrations](https://orm.drizzle.team/docs/drizzle-kit-generate).

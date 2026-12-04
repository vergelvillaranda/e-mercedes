# Database foundation — Prompt 04

Prompt 04 defines storage, migrations and bootstrap data. Prompt 05 now adds
server-side authentication/authorization and security audit writers; see
[authentication architecture](authentication.md). Business records and public
database endpoints remain unimplemented. Existing migrations are unchanged.
TUPAD now has an **isolated-only persistence candidate**, described below;
it is not part of the active schema entry point, migration journal or UI.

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
Prompt 05 aligns shell navigation metadata with this catalog without renaming
routes. Navigation filtering is UX; server policy enforces grants and scope.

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
- `CDSP_DATABASE_URL`: dedicated restricted CDSP runtime URL. It never falls
  back to `DATABASE_URL` or migration credentials; configure it only after the
  reviewed CDSP candidate schema and exact grants are applied and verified.
- `DATABASE_SSL_CA`: optional PEM CA from Supabase if Node's trust store does
  not trust its certificate. Keep TLS verification enabled. Percent-encode
  credentials in URLs. Only `sslmode` is supported as a URL query parameter;
  omitted means verified TLS, `verify-full` is explicit verified TLS. Use
  `sslmode=disable` only for a non-production loopback local database.

Supabase public URL/publishable key are used by Prompt 05 Auth. Privileged
Supabase API credentials are not normal runtime configuration; the local-only
bootstrap prompts for a secret API key. An API key is NOT a PostgreSQL URL.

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

No RLS policies are implemented. Application authorization now uses the existing
Supabase verified identity, ACTIVE profile, actual-grant RBAC and program scope;
see [authentication](authentication.md). RLS enablement is deliberately deferred:
private/unexposed schema plus revoked browser-role
privileges is the interim boundary, not an assertion that the app is secure.
Audit all seven tables and future business tables with Prompts 05–06. Decide
how verified JWT identity reaches DB queries; owner/BYPASSRLS connections do
not magically enforce JWT-based policies. Provision least-privilege runtime
DB credentials (no persistent database/schema CREATE or migration privileges,
no audit UPDATE/DELETE/TRUNCATE)
and review RLS, actor integrity, grants and program scope before adding data.

The CDSP schedule candidate remains outside the foundation journal. Its applied
module, source file and SHA-256 are recorded in
`drizzle.__candidate_migrations` in the same serialized transaction as the
schema/data changes. Keep `epeso_cdsp_runtime` NOLOGIN until its exact grants
pass the runtime catalog gate; enable login and configure
`CDSP_DATABASE_URL` separately. The gate permits PostgreSQL's inherited,
session-local TEMP capability, but still rejects persistent CREATE privileges
and checks functions/objects only in schemas the role can use. Do not repair
this by changing global PUBLIC grants.

Future migrations creating tables/functions must explicitly revoke unwanted
privileges. Schema-local default revokes cannot override globally inherited
default grants in PostgreSQL; do not change Supabase-wide defaults here.
Never grant browser roles schema USAGE/expose `app` before a reviewed RLS design.
Trusted DB operators remain privileged; server identity checks do not constitute
database-level JWT/RLS integration. No live business records may be connected to
UI write endpoints before the documented activation gates are approved.

References: [Supabase identity profiles](https://supabase.com/docs/guides/auth/managing-user-data),
[connections and pooling](https://supabase.com/docs/guides/database/connecting-to-postgres),
[API exposure](https://supabase.com/docs/guides/api/securing-your-api), and
[Drizzle migrations](https://orm.drizzle.team/docs/drizzle-kit-generate).

## TUPAD persistence candidate — not activated

`src/features/tupad/persistence/` contains a candidate Drizzle model, SQL
migration, validation/field matrix, column-right matrix, repository, service and
Create/Edit Server Action boundaries. The schema is deliberately **not exported
by `src/db/schema/index.ts` or enrolled in `drizzle/meta/_journal.json`**.
The actions use the existing verified-user guard, strict input/Origin checks and
transactional service, but their application database binding deliberately fails
closed as unavailable. No application UI calls them; no live connection fallback
or environment-based enable switch exists. Only the isolated Next test build
replaces this connector and identity provider. Synthetic UI remains in-memory.
These proposed limits are testable engineering defaults, not approved office
policy. No online Supabase migration, write, grant or credential change is authorized.

### Proposed field model

One `app.tupad_participations` row represents a participation/source occurrence,
not a unique person. PDF §§5.3, 7.2 and 7.3 supply the business fields; the existing
19-field demo matrix supplies provisional UI limits. Empty optional strings are
stored as NULL. No invented sex enumeration, contact format, age/future-birthdate
restriction, batch parsing or status-transition formula is imposed.

| Form field / DB column | Proposed storage | New manual application | Historical registry / payroll |
| --- | --- | --- | --- |
| TUPAD ID / tupad_id | varchar(120) | Provisionally required | Nullable; never generate an official ID |
| First name / first_name | varchar(120) | Provisionally required | Nullable; never split an unsplit name by guessing |
| Middle name / middle_name | varchar(120) | Optional | Nullable |
| Last name / last_name | varchar(120) | Provisionally required | Nullable |
| Extension name / extension_name | varchar(120) | Optional | Nullable |
| Sex / sex | varchar(120) | Optional free text | Nullable |
| Birthdate / birthdate | date, YYYY-MM-DD string | Optional valid calendar date | Nullable; invalid supplied dates require review |
| Contact number / contact | varchar(80) | Optional text | Nullable |
| Street / street | varchar(240) | Optional | Nullable |
| Barangay / barangay | varchar(120) | Optional | Nullable |
| Municipality / municipality | varchar(120) | Optional; no automatic locality | Nullable |
| Province / province | varchar(120) | Optional; no automatic locality | Nullable |
| Batch / Period / batch_period | varchar(120) | Optional, unparsed | Nullable; preserve source value |
| Status / status | app.tupad_status | Required; Pending/Approved/Released/Completed only | System-derived by approved historical rule below |
| Days worked / days_worked | integer, 0–999999 proposed | Optional | Registry NULL; payroll nullable, validate if supplied |
| Daily wage / daily_wage | exact numeric string | Optional | Registry NULL; payroll nullable |
| Total amount / total_amount | exact numeric string | Optional; independent of status | Registry NULL; payroll nullable; controls historical classification |
| Source file / source_file | varchar(240) | Rejected from ordinary manual payload | Required, system-managed exact label |
| Source sheet / source_sheet | varchar(240) | Rejected from ordinary manual payload | Required, system-managed exact label, including original spacing |

`full_name` (varchar(500)) is composed from manual name parts. A historical
`originalFullName` input (proposed maximum 240) preserves an unsplit source name
instead. Name-part reconciliation when both forms exist is still an owner/source
mapping decision. Both representations can be retained without guessing.

Monetary columns use unconstrained PostgreSQL `numeric`, returned as **strings**,
with checks for non-negative finite values, at most 12 integer digits and at most
2 fractional digits. This deliberately rejects excess scale rather than letting
`numeric(14,2)` silently round before a CHECK can examine the original scale.
These are proposed bounds/precision, not approved payroll policy. No JavaScript
floating-point arithmetic, wage multiplication or payroll-release inference occurs.
[PostgreSQL numeric behavior](https://www.postgresql.org/docs/17/datatype-numeric.html).

Technical fields are separate from editable business fields:

- `id`: internal generated UUID PK, not an official TUPAD identifier.
- `origin`: MANUAL / HISTORICAL_REGISTRY / HISTORICAL_PAYROLL, technical lineage
  kinds, **not additional official statuses**.
- `submission_id`: required UUID for manual idempotency; unique; NULL for history.
  The same submission cannot produce two records. This is not person deduplication.
- Imported rows require `source_row` (positive worksheet row),
  `source_artifact_sha256` (original bytes' lowercase SHA-256), `import_run_id`
  (UUID), plus source file/sheet. A future trusted importer derives these values;
  ordinary forms cannot assert them. File/sheet labels are metadata, never file
  paths to open. No spreadsheet parser/upload/storage workflow is implemented.
- `(source_artifact_sha256, source_sheet, source_row)` is unique, preventing replay
  of the same source occurrence even with a new run ID or renamed file. Changed
  file bytes, renamed tabs, cross-file overlap and legitimate repeated participation
  need reviewed reconciliation; this key does not solve person/entity deduplication.
- `created_by` / `updated_by`: verified app profile UUID FKs with RESTRICT;
  `created_at` / `updated_at`: database timestamps; `version`: positive integer
  maintained by the update trigger. Identity, creation metadata and provenance
  cannot be changed through an ordinary UPDATE.

There is **no unique constraint on names, contact, birthdate, TUPAD ID or
TUPAD ID+batch**. An internal submission/source identity is unique; a beneficiary
can have multiple legitimate participations. The demo now also permits repeated
TUPAD IDs, prevents submission-key replays and identifies participation actions
unambiguously. Its 17 manual controls exclude source file/sheet; authorized
details retain those references, and demo edits preserve them unchanged.
Official identifier scope and duplicate-review workflow need owner approval.

### Historical classification and correction boundary

Approved owner interpretation of PDF §7.3 is preserved:

- Valid positive computed total present → Released.
- Computed total absent/missing → Pending, without guessing wages or days.
- Zero → review required; do not persist an automatically classified row yet.
- Negative, malformed or out-of-proposed-range/precision → validation failure
  requiring source review; never auto-Released.
- Registry-only history retains NULL payroll figures; supplied payroll figures in
  a registry-only intake are referred for review instead of reclassifying origin.
- Worksheet labels, including PAYROLL and DIDNT WORK, never determine status.
  No separate payment-evidence prerequisite is added.

The internal `acceptHistorical` seam accepts already-mapped **synthetic test**
inputs, not actual spreadsheets. Ordinary manual editing of historical rows is
refused pending a separately approved correction/reclassification workflow.
Uncertain rows are returned for review without persisting a guessed status;
an actual quarantine/review store is not implemented. Source originals, snapshot
policy, file custody and actual historical source inventory remain approval gates.

### Server, transaction, audit and least-privilege contract

The service requires an injected Drizzle connection and trusted
`getVerifiedUser`. It has no default connection/environment fallback. Future
integration must bind the existing server-side `requireUser`/verified Supabase
`getUser`, never accept identity, role, assignments, actors or authorization
context from client input. Each call reloads ACTIVE profile, actual database
grants and program assignments and invokes the existing policy: TUPAD view plus
the requested create/update/import permission. SUPER_ADMIN bypasses assignment
only, never a missing grant. No Auth/RBAC implementation is replaced.

Each operation uses a repeatable-read transaction. A profile share lock prevents
disable/role reassignment from committing through a write in progress. Grant and
assignment changes are a consistent fresh snapshot per call: an already
authorized in-flight operation can finish before a concurrent revocation;
new requests recheck. Immediate cancellation of every in-flight grant change
is not claimed. Updates also compare `expectedVersion`; conflicts/serialization
failures return a fixed category, never silently overwrite or automatically retry.
[PostgreSQL row locking](https://www.postgresql.org/docs/17/explicit-locking.html),
[Drizzle transactions](https://orm.drizzle.team/docs/transactions).

CREATE/UPDATE/IMPORT append an actor-bound audit event **in the same transaction**.
Audit failure rolls back the record and version. Metadata contains only fixed
source and version; old/new beneficiary snapshots, names, contacts, source labels,
request objects and provider/database diagnostic objects are not copied. The
required historical/financial change-detail audit policy still needs approval.
Existing append-only audit triggers remain in force. Error results contain only
fixed categories: validation, denied, duplicate, not_found, conflict,
review_required, unavailable. No raw SQLSTATE message/query/parameter/cause is logged.

Lists use allowlisted sort columns/direction, literal escaped search across
summary fields, UUID tie-breaking, bounded page number and page sizes 10/20/50.
Only summary DTOs are returned; birthdate/contact/money/provenance are excluded
from list results. Authorized detail access returns an explicit field projection.
No full-row serialization or generic CRUD endpoint exists. Deep-pagination/count
cost and any wider searchable-field disclosure require measured/approved review.

`actions.ts` exports Create/Edit only. It authenticates through the existing
requireUser, rejects unknown actor/permission/provenance keys, and delegates
ACTIVE profile/grant/program checks plus expected-version/audit handling to the
service. Successful action DTOs contain only id/version. Next's built-in Origin
protection remains intact; the action additionally requires a valid same-Host
HTTP(S) Origin and rejects cross-site fetch metadata. Missing Origin fails
closed. No forwarded-host or wildcard bypass is added; a reverse proxy with a
different external authority requires separately reviewed configuration.

`privileges.ts` records the exact proposed column capability matrix:

- Existing Auth SELECT columns and UPDATE(profiles.last_login_at) remain necessary
  for policy lookup/profile locking. No catalog/grant/program writes are needed.
- TUPAD SELECT: detail/summary fields and created_at for ordering, **not** internal
  submission/hash/source-row/run/actor metadata. INSERT: the 31 explicit
  Drizzle columns, including DEFAULT-filled fields. UPDATE: 19 named editable/
  derived fields including updated_by, excluding identity/provenance/version/
  timestamps. Trigger updates require no direct client timestamp/version grants.
- Existing 12-column audit INSERT only; no SELECT/RETURNING/mutations.
- app schema and status type USAGE; no ownership, role membership, grant options,
  CREATE, TEMP, DELETE, TRUNCATE, private function EXECUTE or future-object rights.
  Migration objects remain maintenance-owned; new table/type/function access is
  revoked from PUBLIC and API roles in the same creation transaction.

These SQL rights remain service capabilities, **not row-level end-user policy**.
A compromised runtime can use its allowed columns across rows and could forge
allowed INSERT actor/timestamp/provenance values; the trusted service boundary
remains essential. Private schema/API-role revocations are not a new JWT/RLS design.
No live role/ACL provisioning is included or authorized.

### Isolated verification and remaining activation gates

The opt-in harness is `tests/tupad-persistence/isolated.integration.ts`. It refuses
normal invocation, never loads `.env`, clears DB/Supabase variables in its own
process, and has no URL or environment-selected target. It independently checks
the fixed retained container's image/purpose, no network/published ports, task-only
mounts and private socket parent; PostgreSQL cluster marker, database, login and
Unix-only transport are checked before writes. Each execution creates a **fresh**
fixture database and separate random-password maintenance/runtime roles; it does
not overwrite the retained LP database. Foundation migrations/seed run only in
that new synthetic fixture. The auth.users prerequisite is a UUID stub, not real
Supabase Auth. The candidate migration runs in one maintenance transaction, not
through the online journal. No credential plaintext or raw driver errors are saved.
Fixture role password verifiers remain only inside the private disposable cluster.

Run only after separately verifying and starting that exact disposable container:

```bash
env -u NODE_TEST_CONTEXT node --conditions=react-server --import tsx \
  tests/tupad-persistence/isolated.integration.ts --isolated-tupad
```

For real Next action POST verification, first build the standalone
`tests/tupad-persistence/next-fixture` with `TUPAD_ACTION_FIXTURE=isolated-only`,
`NEXT_TELEMETRY_DISABLED=1` and `next build --webpack`, then add `--next-actions`
to the opted-in harness command. The harness checks build freshness and refuses
an occupied port; it starts a new loopback-only Next server at 127.0.0.1:4320
with an allowlisted environment containing only synthetic runtime credentials.
Build-time webpack replacement is confined to this test config; the normal
application's Next config/verified-user guard are unchanged. Cookies identify
synthetic fixture users only: **authentication is mocked**, not Supabase-verified.
Actual action compilation/POST/Origin handling, actual SQL permissions, service
validation, concurrency and atomic auditing are not replaced. The normal preview
browser suite remains separate at port 4318. No traces/screenshots/storage-state
or plaintext credential artifacts are recorded, and owned test processes close
afterward. This verifies a compiled isolated fixture, not the production workspace
or a genuine provider session/pooler/TLS integration.

No automatic container/image download, production connection or privileged OS
installation occurs. The harness retains synthetic data for review; the operator
returns the container to its original stopped state after verification. Changed
socket/storage/container identities require a newly reviewed isolation target,
not an arbitrary connection-string override. The fixture uses Unix sockets;
it does **not** certify Supabase TLS/poolers or real-authenticated Next requests.

Before live integration, obtain explicit approval for:

1. Required/optional field matrix, name/source mapping and original-name precedence,
   text/contact/sex/date conventions, days/money bounds and precision, manual status
   transitions and any financial edit restrictions. Current demo limits remain provisional.
2. Official TUPAD identifier scope, participation/batch definitions and duplicate/
   replay/corrected-file reconciliation; never enforce one participation per person.
3. Zero/invalid historical total review, source custody, correction/import preview,
   reconciliation/quarantine and audit detail/retention/archive policies. No hard
   delete/purge/import is enabled by this candidate.
4. Exact live migration SQL/snapshot/journal enrollment, provider-managed Auth FK
   authority, backup/rollback/acceptance procedure and target. Do not copy this
   isolated auth.users stub or fixture role provisioning to Supabase.
5. Least-privilege runtime provisioning/secret separation and custom-role pooler/TLS
   validation. Existing online elevated-runtime findings are not remediated here.
6. A separately authorized isolated real-Auth/Next integration test and reviewed
   server endpoint binding to requireUser, validation, minimized DTOs and this
   service. Keep the working synthetic preview until those gates pass.

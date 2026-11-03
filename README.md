# e-PESO Mercedes

Internal records management system for the Public Employment Service Office
of Mercedes, Camarines Norte.

## Local development

Requirements:

- Node.js supported by Next.js 16
- PostgreSQL (Supabase-hosted or compatible)

Copy `.env.example` to `.env.local` and supply the required values. Never
commit `.env.local` or server credentials.

```bash
npm install
npm run dev
```

## Validation

```bash
npm run lint
npm run typecheck
npm run test:db
npm run test:auth
npm run db:check
npm run build
```

## Source organization

- `src/app` — App Router routes, layouts, and global styles
- `src/components` — shared presentational components and shadcn/ui primitives
- `src/config` — centralized application configuration
- `src/lib` — framework-agnostic shared utilities
- `src/db` — server-only connection, modular schemas and bootstrap definitions

## Design system

Run `npm run dev` and visit `/design-system` for the component reference.
The route returns 404 outside development and contains only labeled UI
demonstration specimens. See [design-system conventions](docs/design-system.md)
for semantic tokens, component usage, accessibility, and responsive patterns.

## Application shell

Visit `/dashboard` (or `/`, which redirects there) for the shared workspace.
TUPAD reads existing Supabase records; other program workspaces currently use
fictional data and temporary edits. All modules are behind Supabase authentication and
server-side ACTIVE-profile, permission and program-scope checks. Sign in at
`/login`; profiles are not automatically created on login.
See [application-shell architecture](docs/application-shell.md) for navigation,
routes, responsive behavior, and future integration boundaries.

## Database foundation

See [database architecture and workflow](docs/database.md) before configuring
Supabase or applying a migration. Generation and the existing UI build do not
require credentials; migrations and seeds are explicit operator actions.

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
```

## Authentication

See [authentication architecture and operator workflow](docs/authentication.md)
for SSR sessions, private-schema RBAC, Supabase signup settings, deployment
hardening and the explicit first-SUPER_ADMIN bootstrap procedure. The normal
application uses no privileged Supabase API key. No Super Admin is created
automatically. RLS policies and business-record tables remain deferred; the
private schema is inaccessible to browser roles.

## TUPAD and Vercel

TUPAD uses existing normalized `app.tupad_*` tables. Directory filters, sorting
and pagination run in PostgreSQL. Details load on demand. Create/edit/decision
Server Actions recheck identity, permissions and record versions and save audit
history transactionally. Imported source identity/provenance is preserved.
Decisions apply to manual applications; historical classifications are retained.

`TUPAD_READ_DATABASE_URL` supports read-only access. Permanent writes require
`TUPAD_DATABASE_URL` with a restricted runtime role; owner/maintenance credentials
are refused. The current hosted reader has no write privileges. Review
`scripts/tupad-runtime-grants.sql` and approve its execution before provisioning
that role. Set its password privately. Do not run imports or migrations on startup.
The same restricted connection can replace an owner-level `DATABASE_URL` for
foundation authentication/auditing once its grants are verified.

Vercel hosts this Next.js frontend/backend together (`vercel.json`). Import the
repository with the Next.js preset and configure server-only `DATABASE_URL`,
`TUPAD_DATABASE_URL`, optional `TUPAD_READ_DATABASE_URL`, and `DATABASE_SSL_CA`.
Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` too.
Keep `DATABASE_MIGRATION_URL` and administrative provider keys out of Vercel.
Node 22.x and Webpack production builds are configured in `package.json`.
Use the Supabase transaction pooler with prepared statements disabled (already
configured), verified TLS and a supported Node runtime. Match the Supabase Auth
site/redirect URLs to the approved deployment domain. Environment values belong
in Vercel settings, never in committed configuration. See the official
[Vercel environment guide](https://vercel.com/docs/environment-variables) and
[Supabase Vercel connection guidance](https://supabase.com/kb/faqs/database/nextjs-on-vercel).

Before a public deployment: approve the restricted-role setup, verify genuine
login and role denial on an approved preview, then approve publication. No public
deployment, production migration or real-record mutation is performed by tests.

`npm run tupad:check` performs read-only connection/schema checks and reports no
credentials. A missing writer is reported as not ready. Set `TUPAD_DATABASE_URL`
to the restricted role's direct URI or Supavisor URI (username
`epeso_tupad_runtime.<project-ref>` for the shared pooler). Set `DATABASE_URL` to
the same verified restricted connection for login/RBAC/auditing. Never copy the
owner URI into either runtime variable. A fresh isolated test of the exact grant
script is available as `npm run test:tupad:runtime` (requires the existing local
Podman fixture prerequisites); it never loads hosted credentials.

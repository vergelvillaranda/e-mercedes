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
All business modules are placeholders behind Supabase authentication and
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

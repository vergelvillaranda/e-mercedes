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
npm run build
```

## Source organization

- `src/app` — App Router routes, layouts, and global styles
- `src/components` — shared presentational components and shadcn/ui primitives
- `src/config` — centralized application configuration
- `src/lib` — framework-agnostic shared utilities

## Design system

Run `npm run dev` and visit `/design-system` for the component reference.
The route returns 404 outside development and contains only labeled UI
demonstration specimens. See [design-system conventions](docs/design-system.md)
for semantic tokens, component usage, accessibility, and responsive patterns.

## Application shell

Visit `/dashboard` (or `/`, which redirects there) for the shared workspace.
All modules are placeholders; authentication and authorization are not connected.
Do not deploy real records into this unauthenticated shell.
See [application-shell architecture](docs/application-shell.md) for navigation,
routes, responsive behavior, and future integration boundaries.

Feature, database, authentication, validation, and authorization directories
should be introduced only when they contain working implementation.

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

Feature, database, authentication, validation, and authorization directories
should be introduced only when they contain working implementation.

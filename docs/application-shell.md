# Application shell

## Scope and access

Prompt 03 established this shell. Prompt 05 now protects it with Supabase Auth,
ACTIVE-profile checks and database-backed permission/program authorization.
The account area shows minimized authenticated profile metadata and real logout.
See [authentication architecture](authentication.md) for the security boundary
and operator prerequisites. Module CRUD, global search, notifications and
dashboard data remain unimplemented.

## Routes and layout

`src/app/(workspace)/layout.tsx` owns the shared `AppShell`. The root layout
retains Bricolage, global styles, and the single Toaster. Pages remain Server
Components passed through the interactive shell as children. `/` redirects
to `/dashboard`. `/design-system` stays outside the shell and navigation;
its development-only guard remains, with settings-view authorization added.

Explicit placeholder routes:

- `/dashboard`, `/search`, `/calendar`
- `/programs/tupad`, `/programs/spes`, `/programs/livelihood`, `/programs/ofw`, `/programs/tesda`
- `/job-seekers`, `/job-referrals`
- `/cdsp`, `/gip`, `/arta`, `/reports`
- `/administration/users`, `/administration/audit-logs`, `/administration/settings`

Each stub uses `ModulePlaceholder`, `PageHeader`, and navigation metadata for
its title/description. Replace individual stubs as modules are implemented.
Unknown authenticated routes retain Next.js 404 behavior; Proxy first redirects
unauthenticated requests to login. No catch-all pretends records exist.

## Navigation configuration

`src/config/navigation.ts` is the single typed source for desktop/mobile
navigation, module labels, and route context. Items have label, href,
Lucide icon, description, optional `requiredPermission`, and optional children.
Permission strings use the canonical catalog. The server supplies allowed
paths based on real database grants and program assignments; navigation filters
for UX. Server leaf pages and future operations independently enforce policy.

Six simple, always-expanded groups make modules scannable without extra
clicks. Optional children render recursively if genuinely needed later.
Active matching uses path boundaries and chooses the most specific registered
item: `/programs/tupad/123` identifies TUPAD, but `/programs/tupad-extra` does not.

Breadcrumbs use human-readable metadata. Group labels are plain text, not
broken links. Unknown future detail segments use "Record", not raw IDs.
Future detail pages can supply explicit breadcrumbs through PageHeader for
workflow-specific context.

## Layout and accessibility

- At 1024px and above: stable 240px sidebar, independently scrollable navigation,
  pinned brand/account areas, 64px sticky neutral topbar, natural document scroll.
- Below 1024px: 288px left shadcn Sheet, bounded to viewport width. Both
  presentations use the same `AppSidebar` and navigation configuration.
- Navigation links close the drawer. Escape/backdrop/close button dismiss it;
  Base UI handles trapping and restoring focus. Resizing to desktop closes
  an open drawer so it cannot leave the page scroll-locked.
- Active links have a contrasting fill, stronger weight, a leading indicator,
  and `aria-current="page"`. Sidebar focus uses the light `sidebar-ring` token.
- PageContainer uses available workspace width: 16px mobile and 24px
  tablet/desktop padding. Unlike the bounded internal design reference,
  future record tables need the full working area.
- PageHeader supports title, description, optional actions, and optional
  breadcrumbs. Actions wrap on small screens. The topbar provides location
  context so placeholders do not repeat breadcrumbs.
- Icons are 16–20px. Touch devices retain 44px controls and navigation links;
  reduced-motion styles remain intact.
- Main content has a skip link; client-side route changes move focus into
  the new content. Icons are decorative; icon-only buttons are named.

## Placeholder controls

Search opens a titled, focus-managed dialog stating it is not implemented.
There is no input, result list, query, or backend call. Ctrl+K / Command+K
opens it outside editable fields, menus, and dialogs. The listener ignores
extra modifiers/repeats and is cleaned up on unmount.

Notifications are disabled and labeled not implemented, with no counts or
invented events. Profile, Change Password and Preferences remain disabled.
Sign Out is a real POST Server Action with official Supabase local sign-out
and cookie expiration. No fake successful actions are shown.

## Validation

Run lint, type checking, and the default production build. If the environment
blocks Turbopack internal port binding, report that failure separately and
additionally run `npm run build -- --webpack`.

Review 375/768/1024/1440px, all destinations, active states and prefix matching,
Sheet closing/focus/resize behavior, account dropdown, search shortcuts and
editable-field exclusions, skip navigation, contrast, motion, and console.

## Completed browser review

The historical Prompt 03 review verified all 17 navigation destinations, titles,
active links, boundary-safe nested-route matching, and persistence of the shared
layout. Production previews at 375, 768, 1024, and 1440px passed overflow and
WCAG-tagged automated checks with no browser errors or warnings observed.

Drawer tests covered keyboard trapping, Escape, backdrop dismissal, the close
button, navigation selection, focus return, and resizing across the desktop
breakpoint. Search tests covered both Ctrl+K and Command+K and exclusions for
editable controls. Account actions remain disabled; mobile menu bounds and
contrast were checked. A 200% text-size check also passed. This historical
review predates authentication; Prompt 05 integration acceptance is separately
documented and does not claim browser tests with real authenticated identities.

The final-source development review additionally checked skip navigation and
main focus indication, touch target size, long module labels, reduced motion,
and the standalone `/design-system` reference. This supplements automated
checks rather than claiming formal accessibility certification.

Final validation: `npm run lint` and `npm run typecheck` passed.
`npm run build` remained environment-blocked by Turbopack's internal port
binding (`Operation not permitted`), including the escalated retry.
`npm run build -- --webpack` passed on the final source without the earlier
resource-related page-generation retries. The production design-reference
output retains a 404 status. Diff/formatting checks passed; no dependencies,
secrets, or business operations were introduced.

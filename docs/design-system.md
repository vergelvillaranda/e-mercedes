# Design-system conventions

## Scope and preview

Visit `/design-system` with `npm run dev`. The Server Component rejects the
route with `notFound()` unless `NODE_ENV` is `development`. The preview has
noindex metadata, fixed calendar demonstration dates, and labeled component
specimens. Its specimen search/filter, selection, pagination, menus, dialogs, and messages are local
demonstrations, never business operations.

The supported theme is light. The existing `.dark` token scaffold is retained
for future work, but there is no theme provider, toggle, or dark-mode promise.
Keep future dark-mode changes in the token layer rather than duplicating UI.

## Tokens and typography

Colors live in `src/app/globals.css`. Use semantic Tailwind utilities instead
of palette literals in components:

| Purpose                          | Tokens                                                    |
| -------------------------------- | --------------------------------------------------------- |
| Content surfaces                 | `background`, `card`, `popover` and their foregrounds     |
| Main action                      | `primary`, `primary-foreground`, `primary-hover`          |
| Secondary action                 | `secondary`, `secondary-foreground`                       |
| Supporting text and neutral fill | `muted`, `muted-foreground`                               |
| Selected or highlighted content  | `accent`, `accent-foreground`                             |
| Surface boundaries               | `border`                                                  |
| Control boundaries and focus     | `input`, `ring`                                           |
| Dangerous action or validation   | `destructive`                                             |
| Status backgrounds and text      | `info`, `success`, `warning`, `danger` and `*-foreground` |
| Future deep surfaces and charts  | Existing `sidebar-*` and `chart-*` tokens                 |

`secondary` remains neutral. Positive green uses `success`; warning text is
darker than the conceptual warning accent for small-text contrast. Controls
use a stronger `input` border than decorative card/table borders.

Bricolage Grotesque remains loaded once through `next/font/google` in the root
layout. Google Fonts is accessed during builds, not by users' browsers.

| Utility              | Convention                                   |
| -------------------- | -------------------------------------------- |
| `type-page-title`    | Responsive 24–28px, semibold, tight tracking |
| `type-section-title` | 18px, semibold                               |
| `type-card-title`    | 16px, semibold                               |
| `type-body`          | 14px, normal, generous reading line height   |
| `type-table`         | 14px, compact line height                    |
| `type-helper`        | 13px, muted                                  |

These roles do not change HTML semantics. Use an `h1` for the page title,
`h2` for sections, and an appropriate heading level for nested content.

## Layout and interaction

Use `page-container` for 16px mobile and 24px tablet/desktop horizontal
padding. Its width is bounded at the standard `max-w-7xl` scale. Use standard
Tailwind spacing: 1–2 for tightly related content, 3–5 for component groups,
6 for section relationships, and 8 for major sections. Avoid fixed heights
for text or page content. Do not wrap every heading, toolbar, or example in a card.

The base radius is 8px: small/medium 6px, controls 8px, cards 10px, and
dialogs 14px. Statuses use small corners. Cards have a 1px semantic border,
16px padding, and no shadow; popup elevation remains reserved for overlays.

Buttons retain the installed shadcn variants: standard/icon 36px, small 32px,
and large 40px. Inputs and default Select triggers are 36px. Primary hover uses
`primary-hover`; color transitions last 150ms. On coarse-pointer devices,
controls and menu items have 44px minimum touch heights. Calendar cells adapt
to the viewport (approximately 41px at 320px) so seven columns fit without
shrinking the page. Reduced-motion CSS covers library
transitions and Skeleton animation; loading icons use `motion-safe`.

## Reusable components

- `StatusBadge`: pass explicit `status` text and a `variant` of `neutral`,
  `info`, `success`, `warning`, or `danger`. Feature code owns status-to-variant
  mappings. Visible text carries meaning; soft color is supplementary.
- `ActionButton`: composes shadcn Button with `isLoading` and `loadingLabel`.
  Loading disables activation and exposes `aria-busy`. Use a descriptive
  loading label; place important progress in nearby live content as needed.
- `FormField`: requires an explicit, unique `id` and a visible `label`. Spread
  the control render props onto Input/Textarea. For Select, supply the `id`
  and `required` to Select.Root and the ARIA props to SelectTrigger. This
  associates descriptions and errors without coupling to RHF or Zod.
- `TableSurface`: requires a descriptive `label`, adds a keyboard-focusable
  scrolling region, selected-row styles, and an optional footer. Compose with
  the existing shadcn Table. Set `scope="col"` on headers and include a table
  caption. Mark selected rows using `data-state="selected"`; the selecting
  control must also expose its selection state. Do not squeeze columns to
  fit mobile: horizontal scrolling is the baseline, with feature-specific
  column prioritization or alternate presentation added later.
  With standard icon actions, desktop rows are approximately 49px high.
  Place a proportionate, visibly labeled search/filter toolbar above the
  table rather than inside an extra card. Search/filter examples on the preview
  operate only on generic in-memory UI specimens, never business records.
- `FeedbackState`: accepts an empty/error/forbidden visual variant, title,
  optional description, icon, and action. Use safe, human-readable copy.
  This component does not authorize access or replace server-side checks.
- `CardSkeleton`, `TableSkeleton`, `PageContentSkeleton`: reuse shadcn
  Skeleton, expose loading labels, and hide visual placeholders from assistive
  technology. Set `aria-busy` on the affected live content while it loads.

## Forms, dialogs, and feedback

Keep visible labels even when placeholders exist. Required fields use both
text indication and the control's required state. Put field errors adjacent
to the control, associate them through `aria-describedby`, and set
`aria-invalid`. Convert validation/backend errors into approved user-facing
messages before passing them to presentation components. Preserve disabled
states and focus indication. RHF/Zod integration belongs to actual form work.

Reuse shadcn Dialog or AlertDialog. Every dialog must include its Title and
an optional Description. Let Base UI manage focus trapping, dismissal, and
return to the trigger. Use a neutral dimmed backdrop, not backdrop blur. Bound tall popup content to the viewport and allow
internal scrolling, as demonstrated in the preview. Use clearly named primary
and cancel actions. Neutral
archive actions are distinct from permanent deletion; destructive actions
require explicit, contextual confirmation.

One shadcn Sonner `Toaster` is mounted in the root layout, using the light
semantic surfaces. Use `toast.success` for transient confirmations. Keep
required decisions, validation, persistent errors, and instructions inline.
Never pass raw exception messages or backend responses into toast text.

All keyboard controls retain visible focus. Decorative icons use
`aria-hidden`; icon-only controls require an accessible name. Components and
preview content must remain usable at mobile widths and when text is zoomed.

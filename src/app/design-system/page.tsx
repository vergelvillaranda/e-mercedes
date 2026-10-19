import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { requirePageAccess } from "@/lib/auth/server";

import { FeedbackState } from "@/components/feedback/feedback-state";
import {
  CardSkeleton,
  PageContentSkeleton,
  TableSkeleton,
} from "@/components/feedback/content-skeleton";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { appConfig } from "@/config/app";
import {
  ButtonExamples,
  DialogExamples,
  FormExamples,
  RetryExample,
  TableExample,
  ToastExamples,
} from "./preview-examples";

export const metadata: Metadata = {
  title: `Design system | ${appConfig.name}`,
  robots: { index: false, follow: false },
};

const sections = [
  ["foundation", "Foundation"],
  ["type", "Typography"],
  ["palette", "Colors"],
  ["buttons", "Buttons"],
  ["forms", "Forms"],
  ["badges", "Badges"],
  ["cards", "Cards"],
  ["tables", "Tables"],
  ["feedback", "Feedback"],
  ["overlays", "Dialogs"],
] as const;

const colorSamples = [
  { name: "Background", token: "background", className: "bg-background" },
  { name: "Surface", token: "card", className: "bg-card" },
  { name: "Primary", token: "primary", className: "bg-primary" },
  {
    name: "Primary hover",
    token: "primary-hover",
    className: "bg-primary-hover",
  },
  { name: "Secondary", token: "secondary", className: "bg-secondary" },
  { name: "Selection", token: "accent", className: "bg-accent" },
  { name: "Text", token: "foreground", className: "bg-foreground" },
  {
    name: "Muted text",
    token: "muted-foreground",
    className: "bg-muted-foreground",
  },
  { name: "Surface border", token: "border", className: "bg-border" },
  { name: "Control border", token: "input", className: "bg-input" },
  { name: "Deep surface", token: "sidebar", className: "bg-sidebar" },
  { name: "Destructive", token: "destructive", className: "bg-destructive" },
] as const;

function PreviewSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6">
      <div className="mb-4">
        <h2 id={`${id}-title`} className="type-section-title">
          {title}
        </h2>
        <p className="type-helper mt-1 max-w-3xl">{description}</p>
      </div>
      {children}
    </section>
  );
}

export default async function DesignSystemPage() {
  // An internal development reference, not an application feature.
  if (process.env.NODE_ENV !== "development") notFound();
  await requirePageAccess("/administration/settings");

  return (
    <>
      <a
        href="#design-content"
        className="sr-only fixed top-3 left-3 z-50 rounded-md bg-card px-4 py-2 focus:not-sr-only"
      >
        Skip to content
      </a>
      <main id="design-content" tabIndex={-1} className="page-container">
        <header className="mb-8">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="type-helper">{appConfig.name} / Internal reference</p>
            <p className="type-helper">Development only</p>
          </div>
          <h1 className="type-page-title">Design system</h1>
          <p className="mt-2 text-body text-muted-foreground">
            Component standards for administrative work. All examples use
            demonstration data.
          </p>
          <nav
            aria-label="Design system sections"
            className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-b pb-4"
          >
            {sections.map(([id, title]) => (
              <a
                key={id}
                href={`#${id}`}
                className="rounded-sm py-1 text-helper font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {title}
              </a>
            ))}
          </nav>
        </header>

        <div className="grid min-w-0 gap-8">
          <PreviewSection
            id="foundation"
            title="Foundation"
            description="Neutral surfaces carry information. Green identifies primary actions, focus, selection, and success."
          >
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
              <div>
                <dt className="font-medium">Spacing</dt>
                <dd className="type-helper mt-1">
                  4 · 8 · 12 · 16 · 20 · 24 · 32px
                </dd>
              </div>
              <div>
                <dt className="font-medium">Page padding</dt>
                <dd className="type-helper mt-1">16px mobile · 24px desktop</dd>
              </div>
              <div>
                <dt className="font-medium">Corners</dt>
                <dd className="type-helper mt-1">
                  6–8px controls · 10px cards · 14px dialogs
                </dd>
              </div>
            </dl>
          </PreviewSection>

          <PreviewSection
            id="type"
            title="Typography"
            description="Bricolage Grotesque. Semibold headings, regular body text, and restrained metadata."
          >
            <div className="divide-y">
              {[
                [
                  "Page title · 24 / 28px",
                  "type-page-title",
                  "Component reference",
                ],
                ["Section · 18px", "type-section-title", "Form controls"],
                ["Subsection · 16px", "type-card-title", "Display preferences"],
                [
                  "Body · 14px",
                  "type-body",
                  "Use visible labels and place validation beside the affected field.",
                ],
                [
                  "Table · 14px",
                  "type-table",
                  "DEMO-001 · Typography specimen · Ready",
                ],
                [
                  "Metadata · 13px",
                  "type-helper",
                  "Demonstration only. No records are changed.",
                ],
              ].map(([label, utility, text]) => (
                <div
                  key={label}
                  className="grid items-baseline gap-1 py-3 sm:grid-cols-[13rem_1fr] sm:gap-4"
                >
                  <p className="type-helper">{label}</p>
                  <p className={utility}>{text}</p>
                </div>
              ))}
            </div>
          </PreviewSection>

          <PreviewSection
            id="palette"
            title="Colors"
            description="Semantic tokens keep styling consistent. Supporting text and control borders use contrast-adjusted values."
          >
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
              {colorSamples.map((sample) => (
                <div
                  key={sample.token}
                  className="flex min-w-0 items-center gap-3"
                >
                  <span
                    aria-hidden="true"
                    className={`size-8 shrink-0 rounded-sm border ${sample.className}`}
                  />
                  <div className="min-w-0">
                    <p className="text-helper font-medium">{sample.name}</p>
                    <code className="type-helper break-all text-xs">
                      {sample.token}
                    </code>
                  </div>
                </div>
              ))}
            </div>
          </PreviewSection>

          <PreviewSection
            id="buttons"
            title="Buttons"
            description="Standard desktop controls are 36px tall. Archive stays neutral; red is reserved for destructive actions."
          >
            <ButtonExamples />
          </PreviewSection>

          <PreviewSection
            id="forms"
            title="Forms"
            description="Visible labels, logical field groups, and inline validation. Help text is used only where it adds context."
          >
            <div className="rounded-xl border bg-card p-4 sm:p-5">
              <FormExamples />
            </div>
          </PreviewSection>

          <PreviewSection
            id="badges"
            title="Badges"
            description="Five semantic families. Status text carries meaning without relying on color or decorative icons."
          >
            <div className="flex flex-wrap gap-2">
              <StatusBadge status="Archived" variant="neutral" />
              <StatusBadge status="Reference" variant="info" />
              <StatusBadge status="Ready" variant="success" />
              <StatusBadge status="Needs review" variant="warning" />
              <StatusBadge status="Attention" variant="danger" />
            </div>
          </PreviewSection>

          <PreviewSection
            id="cards"
            title="Cards"
            description="Use a surface for a meaningful group, not for every heading or control. White fill, a 1px border, and no shadow."
          >
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>
                    <h3>Standard surface</h3>
                  </CardTitle>
                  <CardDescription>16px padding · 10px corners</CardDescription>
                </CardHeader>
                <CardContent>
                  <p>
                    Related content belongs together. Page headings and toolbars
                    can sit outside this boundary.
                  </p>
                </CardContent>
                <CardFooter>
                  <p className="type-helper">
                    Optional footer for supporting context.
                  </p>
                </CardFooter>
              </Card>
              <div className="py-1">
                <h3 className="type-card-title">Unboxed supporting content</h3>
                <p className="mt-2 max-w-md text-muted-foreground">
                  A heading and a short description can establish hierarchy
                  without another card, badge, or icon.
                </p>
              </div>
            </div>
          </PreviewSection>

          <PreviewSection
            id="tables"
            title="Tables"
            description="Compact rows, aligned columns, local specimen filters, selection, and restrained row actions."
          >
            <TableExample />
          </PreviewSection>

          <PreviewSection
            id="feedback"
            title="Feedback"
            description="Keep states near the affected content. Errors explain recovery; skeletons follow the structure being loaded."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border bg-card">
                <FeedbackState
                  title="No specimens available"
                  description="Specimens will appear here when they are added."
                />
              </div>
              <div className="rounded-lg border bg-card">
                <FeedbackState
                  variant="error"
                  title="We couldn't load the specimens."
                  description="Try again. If the problem continues, contact your administrator."
                  action={<RetryExample />}
                />
              </div>
              <div className="rounded-lg border bg-card">
                <FeedbackState
                  variant="forbidden"
                  title="Access unavailable"
                  description="You don't have permission to access this information."
                />
              </div>
              <div className="rounded-lg border bg-card">
                <FeedbackState
                  title="No matching specimens"
                  description="Try a different search term or clear the filters."
                  action={
                    <a
                      href="#tables"
                      className="rounded-sm font-medium underline underline-offset-4"
                    >
                      Review specimen filters
                    </a>
                  }
                />
              </div>
            </div>
            <div className="mt-5 grid min-w-0 gap-4 lg:grid-cols-[1fr_2fr]">
              <div className="min-w-0">
                <h3 className="mb-3 text-helper font-medium">Card loading</h3>
                <CardSkeleton />
              </div>
              <div className="min-w-0">
                <h3 className="mb-3 text-helper font-medium">Table loading</h3>
                <TableSkeleton />
              </div>
            </div>
            <details className="mt-4">
              <summary className="w-fit cursor-pointer rounded-sm text-helper font-medium">
                Page-content loading pattern
              </summary>
              <div className="mt-4">
                <PageContentSkeleton />
              </div>
            </details>
          </PreviewSection>

          <PreviewSection
            id="overlays"
            title="Dialogs & toasts"
            description="Dialogs contain focused decisions. Toasts confirm transient actions; validation and required instructions remain inline."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <h3 className="type-card-title mb-3">Dialog</h3>
                <DialogExamples />
                <p className="type-helper mt-2">
                  Keyboard focus stays inside and returns to the trigger on
                  dismissal.
                </p>
              </div>
              <div>
                <h3 className="type-card-title mb-3">Toasts</h3>
                <ToastExamples />
              </div>
            </div>
          </PreviewSection>
        </div>
        <footer className="type-helper mt-8 border-t pt-4">
          Bricolage Grotesque · Base UI / Nova · Light theme
        </footer>
      </main>
    </>
  );
}

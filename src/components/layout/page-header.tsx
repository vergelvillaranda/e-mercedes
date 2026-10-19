import type { ReactNode } from "react";
import { AppBreadcrumbs } from "./app-breadcrumbs";
import type { BreadcrumbEntry } from "@/config/navigation";

export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  breadcrumbs?: readonly BreadcrumbEntry[];
}) {
  return (
    <header className="mb-6 border-b border-border/70 pb-5">
      {breadcrumbs && (
        <div className="mb-3">
          <AppBreadcrumbs items={breadcrumbs} />
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="type-page-title">{title}</h1>
          {description && (
            <p className="mt-2 max-w-3xl text-body text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
    </header>
  );
}

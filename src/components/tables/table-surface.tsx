import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type TableSurfaceProps = {
  label: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

export function TableSurface({
  label,
  children,
  footer,
  className,
}: TableSurfaceProps) {
  return (
    <div className={cn("records-table-surface min-w-0 rounded-xl border bg-card shadow-xs", className)}>
      <div
        role="region"
        aria-label={label}
        tabIndex={0}
        className="overflow-x-auto rounded-t-xl focus-visible:-outline-offset-2 [&_[data-slot=table-container]]:overflow-visible [&_[data-slot=table]]:min-w-xl [&_[data-slot=table]]:text-table [&_[data-slot=table-head]]:bg-muted/70 [&_[data-slot=table-head]]:px-4 [&_[data-slot=table-head]]:text-xs [&_[data-slot=table-cell]]:px-4 [&_[data-slot=table-cell]]:py-3 [&_[data-slot=table-row][data-state=selected]]:bg-accent"
      >
        {children}
      </div>
      {footer && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
          {footer}
        </div>
      )}
    </div>
  );
}

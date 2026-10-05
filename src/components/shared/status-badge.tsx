import type { ComponentProps } from "react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const appearances = {
  neutral: "bg-muted text-foreground",
  info: "bg-info text-info-foreground",
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  danger: "bg-danger text-danger-foreground",
} as const;

export type StatusVariant = keyof typeof appearances;

type StatusBadgeProps = Omit<
  ComponentProps<typeof Badge>,
  "children" | "variant" | "render"
> & {
  status: string;
  variant?: StatusVariant;
};

// Feature code chooses the visual category; business status mappings stay there.
export function StatusBadge({
  status,
  variant = "neutral",
  className,
  ...props
}: StatusBadgeProps) {
  return (
    <Badge
      {...props}
      variant="outline"
      className={cn(
        "h-auto rounded-sm border-transparent px-2 py-0.5",
        appearances[variant],
        className,
      )}
    >
      <span>{status}</span>
    </Badge>
  );
}

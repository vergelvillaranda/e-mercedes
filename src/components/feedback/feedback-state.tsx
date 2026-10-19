import type { ReactNode } from "react";
import { CircleAlert, Search, ShieldAlert } from "lucide-react";

import { cn } from "@/lib/utils";

const appearances = {
  empty: { icon: Search, className: "text-muted-foreground" },
  error: { icon: CircleAlert, className: "text-danger-foreground" },
  forbidden: {
    icon: ShieldAlert,
    className: "text-warning-foreground",
  },
} as const;

type FeedbackStateProps = {
  variant?: keyof typeof appearances;
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
};

// This is presentation only. A forbidden message never replaces server checks.
export function FeedbackState({
  variant = "empty",
  title,
  description,
  icon,
  action,
  className,
}: FeedbackStateProps) {
  const { icon: Icon, className: appearance } = appearances[variant];

  return (
    <div
      className={cn(
        "flex flex-col items-center px-5 py-10 text-center",
        className,
      )}
    >
      <div
        className={cn("mb-3 flex size-11 items-center justify-center rounded-full bg-muted", appearance)}
        aria-hidden="true"
      >
        {icon ?? <Icon className="size-5" />}
      </div>
      <h3 className="type-card-title">{title}</h3>
      {description && (
        <p className="type-helper mt-1 max-w-sm">{description}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

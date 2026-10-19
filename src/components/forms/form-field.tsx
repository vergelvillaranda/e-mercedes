import type { ReactNode } from "react";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type FieldControlProps = {
  id: string;
  required: boolean;
  "aria-invalid": boolean;
  "aria-describedby": string | undefined;
};

type FormFieldProps = {
  id: string;
  label: string;
  description?: string;
  error?: string;
  required?: boolean;
  className?: string;
  reserveErrorSpace?: boolean;
  children: (props: FieldControlProps) => ReactNode;
};

// Render props associate the control with visible help/error text without
// coupling this presentation component to a validation or form library.
export function FormField({
  id,
  label,
  description,
  error,
  required = false,
  className,
  reserveErrorSpace = false,
  children,
}: FormFieldProps) {
  const describedBy =
    [
      description ? `${id}-description` : undefined,
      error ? `${id}-error` : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className={cn("grid gap-2", className)}>
      <Label htmlFor={id} className="leading-5">
        {label}
        {required && (
          <span className="type-helper font-normal">(required)</span>
        )}
      </Label>
      {children({
        id,
        required,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy,
      })}
      {description && (
        <p id={`${id}-description`} className="type-helper">
          {description}
        </p>
      )}
      {(error || reserveErrorSpace) && (
        <p
          id={`${id}-error`}
          className={cn("text-helper text-destructive", reserveErrorSpace && "min-h-8")}
          aria-live="polite"
        >
          {error}
        </p>
      )}
    </div>
  );
}

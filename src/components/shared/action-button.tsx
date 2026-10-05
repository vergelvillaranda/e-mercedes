"use client";

import type { ComponentProps } from "react";
import { LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";

type ActionButtonProps = ComponentProps<typeof Button> & {
  isLoading?: boolean;
  loadingLabel?: string;
};

export function ActionButton({
  isLoading = false,
  loadingLabel = "Please wait…",
  disabled,
  children,
  ...props
}: ActionButtonProps) {
  return (
    <Button {...props} disabled={disabled || isLoading} aria-busy={isLoading}>
      {isLoading ? (
        <>
          <LoaderCircle
            className="motion-safe:animate-spin"
            aria-hidden="true"
          />
          {loadingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

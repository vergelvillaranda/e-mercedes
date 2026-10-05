import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// Deliberately full-width: record tables should use the available workspace.
export function PageContainer({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("w-full min-w-0 px-4 py-6 sm:px-6", className)}
      {...props}
    />
  );
}

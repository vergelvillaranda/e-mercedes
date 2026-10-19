import Image from "next/image";
import { cn } from "@/lib/utils";

export function PesoBrand({ compact = false, inverse = false }: { compact?: boolean; inverse?: boolean }) {
  return <span className={cn("flex min-w-0 items-center gap-3", inverse && "text-sidebar-foreground")}>
    <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/70 bg-white p-0.5 shadow-xs">
      <Image src="/peso-mark.png" alt="PESO — Public Employment Service Office" width={44} height={44} unoptimized className="size-full object-contain" />
    </span>
    {!compact && <span className="min-w-0">
      <span className="block text-base leading-5 font-semibold tracking-tight">e-PESO <span className="font-normal">Mercedes</span></span>
      <span className={cn("mt-1 block text-[11px] leading-4 tracking-wide", inverse ? "text-sidebar-foreground/85" : "text-muted-foreground")}>PUBLIC EMPLOYMENT SERVICE OFFICE</span>
    </span>}
  </span>;
}

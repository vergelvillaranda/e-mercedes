"use client";

import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { DashboardPanel } from "./presentation";

// Browser-only PDF.js; no CDN worker, public storage URL or supplied URL input.
const LmiRenderer = dynamic(() => import("./lmi-renderer"), { ssr: false, loading: () => <p role="status">Loading PDF viewer…</p> });
export function LmiViewer({ allowed, available = false }: { allowed: boolean; available?: boolean }) {
  return <DashboardPanel title="Labor Market Information" description="Protected LMI PDF · no official or synthetic document is configured.">
    {allowed && available ? <LmiRenderer /> : <>
      <p role="status" className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">{allowed ? "LMI document unavailable. An approved document and its disclosure policy are required." : "LMI document access is restricted."}</p>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="LMI PDF controls">
        <Button variant="outline" size="sm" disabled aria-label="Previous PDF page">Previous page</Button>
        <Button variant="outline" size="sm" disabled aria-label="Next PDF page">Next page</Button>
        <Button variant="outline" size="sm" disabled>Print PDF</Button><Button variant="outline" size="sm" disabled>Download PDF</Button>
      </div>
    </>}
  </DashboardPanel>;
}

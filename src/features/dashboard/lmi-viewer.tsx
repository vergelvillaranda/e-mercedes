"use client";

import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { DashboardPanel } from "./presentation";
import {FileText,Download,Printer,ChevronLeft,ChevronRight,LockKeyhole} from "lucide-react";

// Browser-only PDF.js; no CDN worker, public storage URL or supplied URL input.
const LmiRenderer = dynamic(() => import("./lmi-renderer"), { ssr: false, loading: () => <p role="status">Loading PDF viewer…</p> });
export function LmiViewer({ allowed, available = false, presentation }: { allowed: boolean; available?: boolean;presentation?:"command" }) {
  if(presentation==='command')return <section className="cc-panel cc-lmi" aria-label="Labor Market Information">
    <header className="cc-panel-heading"><div><span className="cc-eyebrow">LABOR MARKET INTELLIGENCE</span><h2><FileText aria-hidden="true"/>Labor Market Information</h2></div><span className="cc-document-badge">PDF</span></header>
    {allowed&&available?<div className="p-4"><LmiRenderer/></div>:<><div className="cc-document-toolbar"><div><FileText aria-hidden="true"/><span>No document selected</span></div><div><Button variant="ghost" size="icon" disabled aria-label="Print LMI PDF"><Printer aria-hidden="true"/></Button><Button variant="ghost" size="icon" disabled aria-label="Download LMI PDF"><Download aria-hidden="true"/></Button></div></div><div className="cc-document-empty"><span className="cc-document-symbol"><FileText aria-hidden="true"/></span><h3>{allowed?'Your labor market reference, in one place':'LMI access is restricted'}</h3><p>{allowed?'No approved LMI document is available yet. Once an authorized PDF is connected, read, print and download it here.':'Your account needs report access to view an authorized document.'}</p><span><LockKeyhole aria-hidden="true"/>{allowed?'Awaiting an approved document':'Permission required'}</span></div><footer className="cc-document-pages"><Button variant="ghost" size="icon" disabled aria-label="Previous PDF page"><ChevronLeft/></Button><span>No pages available</span><Button variant="ghost" size="icon" disabled aria-label="Next PDF page"><ChevronRight/></Button></footer></>}
  </section>;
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

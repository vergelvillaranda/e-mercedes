"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import { Button } from "@/components/ui/button";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
const options = { isEvalSupported: false, disableAutoFetch: true, disableRange: true };
const endpoint = "/dashboard/lmi";

/** Future authorized document presentation. The server currently returns 404.
 * No arbitrary document URL, signed URL, cloud key or document bytes in bundles.
 */
export default function LmiRenderer() {
  const [bytes, setBytes] = useState<ArrayBuffer>();
  const [url, setUrl] = useState("");
  const [pages, setPages] = useState(0), [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false), [retry, setRetry] = useState(0), [printError, setPrintError] = useState(false);
  const container = useRef<HTMLDivElement>(null), printFrame = useRef<HTMLIFrameElement>(null);
  const [width, setWidth] = useState(300);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const resize = new ResizeObserver(entries => setWidth(Math.max(180, Math.floor(entries[0].contentRect.width))));
    resize.observe(element); return () => resize.disconnect();
  }, []);
  useEffect(() => {
    const abort = new AbortController(); let objectUrl = "";
    async function load() {
      try {
        const response = await fetch(endpoint, { credentials: "same-origin", cache: "no-store", redirect: "error", signal: abort.signal });
        if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "application/pdf") throw new Error();
        // Bounded streaming prevents an untrusted response exhausting browser memory.
        const reader = response.body?.getReader(); if (!reader) throw new Error();
        const chunks: Uint8Array[] = []; let length = 0;
        try { for (;;) { const next = await reader.read(); if (next.done) break; length += next.value.byteLength;
          if (length > 10 * 1024 * 1024) throw new Error(); chunks.push(next.value); }
        } finally { await reader.cancel(); }
        const data = new Uint8Array(length); let offset = 0; for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.byteLength; }
        if (new TextDecoder().decode(data.slice(0, 5)) !== "%PDF-") throw new Error();
        if (abort.signal.aborted) return;
        objectUrl = URL.createObjectURL(new Blob([data], { type: "application/pdf" }));
        setUrl(objectUrl); setBytes(data.buffer);
      } catch { if (!abort.signal.aborted) setFailed(true); }
    }
    void load(); return () => { abort.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [retry]);
  const file = useMemo(() => bytes ? { data: new Uint8Array(bytes.slice(0)) } : null, [bytes]);
  return <div ref={container}>
    {failed ? <div role="alert"><p>The PDF could not be displayed. No provider diagnostics were returned.</p>
      <Button className="mt-2" variant="outline" onClick={() => { setBytes(undefined); setUrl(""); setPages(0); setPage(1); setFailed(false); setRetry(value => value + 1); }}>Retry PDF</Button></div> : !bytes ? <p role="status">Loading protected PDF…</p> :
      <Document file={file} options={options} suspense={false} onLoadSuccess={({ numPages }) => setPages(numPages)} onLoadError={() => setFailed(true)} onSourceError={() => setFailed(true)}
        onPassword={() => setFailed(true)} loading={<p role="status">Loading PDF pages…</p>} error={<p role="alert">PDF unavailable.</p>}>
        <Page pageNumber={page} width={width} renderAnnotationLayer={false} onRenderError={() => setFailed(true)} loading={<p role="status">Rendering PDF page…</p>} />
      </Document>}
    <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="LMI PDF controls">
      <Button variant="outline" size="sm" disabled={failed || page <= 1 || !pages} aria-label="Previous PDF page" onClick={() => setPage(value => value - 1)}>Previous page</Button>
      <p role="status" aria-live="polite" className="text-sm">{pages && !failed ? `Page ${page} of ${pages}` : "No PDF page available"}</p>
      <Button variant="outline" size="sm" disabled={failed || !pages || page >= pages} aria-label="Next PDF page" onClick={() => setPage(value => value + 1)}>Next page</Button>
      <Button variant="outline" size="sm" disabled={failed || !url || !pages} onClick={() => { setPrintError(false); const frame = printFrame.current;
        if (frame) { frame.onload = () => { try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } catch { setPrintError(true); } }; frame.src = url; }
      }}>Print PDF</Button>
      <Button variant="outline" size="sm" disabled={failed || !url || !pages} onClick={() => { const link = document.createElement("a"); link.href = url; link.download = "lmi-document.pdf"; link.click(); }}>Download PDF</Button>
    </div>
    <p className="type-helper mt-2">Text selection is available. Download the authorized PDF for an alternative accessible viewer or native print controls.</p>
    {printError && <p role="alert" className="mt-2 text-sm">Browser printing is unavailable. Download the PDF and use your PDF viewer’s print controls.</p>}
    <iframe ref={printFrame} title="Authorized PDF print frame" className="hidden" sandbox="allow-same-origin allow-modals" />
  </div>;
}

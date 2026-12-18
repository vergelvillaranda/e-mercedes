"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { LoaderCircle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RecordModalHeading } from "@/components/records/record-modal";
import {
  loadOfwAssistancePage,
  recordOfwAssistance,
} from "./actions";
import {
  ofwAssistanceInput,
  type OfwAssistancePage,
  type OfwDetail,
  type OfwAssistanceQuery,
} from "./model";

const initialQuery: OfwAssistanceQuery = { search: "", page: 1, pageSize: 20 };
const manila = (value: string) =>
  new Date(value).toLocaleString("en-PH", { timeZone: "Asia/Manila" });

export function AssistanceDirectory({
  open,
  onOpenRecord,
}: {
  open: boolean;
  onOpenRecord: (recordId: string) => void;
}) {
  const [data, setData] = useState<OfwAssistancePage | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);

  const read = useCallback(async (next: OfwAssistanceQuery) => {
    const current = ++generation.current;
    setPending(true);
    setError("");
    try {
      const result = await loadOfwAssistancePage(next);
      if (current !== generation.current) return;
      if (result.ok) {
        setData(result.page);
        setQuery(result.page.query);
      } else {
        setError(result.error);
      }
    } catch {
      if (current === generation.current) {
        setError("Assistance records could not be loaded. Retry the request.");
      }
    } finally {
      if (current === generation.current) setPending(false);
    }
  }, []);

  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) void read(query);
    wasOpen.current = open;
  }, [open, query, read]);

  function navigate(patch: Partial<OfwAssistanceQuery>) {
    void read({ ...query, ...patch });
  }

  const pageCount = data
    ? Math.max(1, Math.ceil(data.total / data.query.pageSize))
    : 1;

  return (
    <section
      hidden={!open}
      className="ofw-card space-y-4 p-3 sm:p-4"
      aria-label="Assistance provided"
      aria-busy={pending}
    >
      <header>
        <h2 className="text-lg font-semibold">Assistance Provided</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Assistance entries are linked to a registered OFW and show the staff
          member who recorded them.
        </p>
      </header>
      <form
        className="flex min-w-0 gap-2"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          void read({ ...query, search, page: 1 });
        }}
      >
        <Input
          className="min-w-0"
          aria-label="Search assistance records"
          placeholder="Search person, assistance type, or details…"
          value={search}
          maxLength={200}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button type="submit" disabled={pending}>
          <Search aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Search</span>
        </Button>
      </form>
      {pending && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" />
          Loading assistance records…
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-destructive p-3 text-sm">
          {error}{" "}
          <Button variant="outline" onClick={() => void read(query)}>
            Retry
          </Button>
        </p>
      )}
      {data && (
        <>
          <div className="ofw-table-scroll" tabIndex={0} role="region" aria-label="Assistance records">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead>
                <tr>
                  {["Registered OFW", "Assistance", "Date provided", "Details", "Outcome", "Recorded by"].map((label) => (
                    <th key={label} scope="col" className="px-4 py-3 text-xs font-medium text-muted-foreground">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id} className="border-t align-top hover:bg-muted/40">
                    <td className="px-4 py-3">
                      <button className="text-left font-semibold text-primary hover:underline" onClick={() => onOpenRecord(row.recordId)}>
                        {row.applicantName}
                      </button>
                    </td>
                    <td className="px-4 py-3">{row.assistanceType}</td>
                    <td className="whitespace-nowrap px-4 py-3">{row.providedOn}</td>
                    <td className="max-w-72 whitespace-pre-wrap px-4 py-3">{row.details}</td>
                    <td className="max-w-56 whitespace-pre-wrap px-4 py-3">{row.outcome || "Not recorded"}</td>
                    <td className="px-4 py-3">
                      <span>{row.staffName}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">{manila(row.createdAt)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.rows.length && !pending && (
            <p className="rounded-xl border p-8 text-center text-sm text-muted-foreground">
              No assistance entries match. Open a registered OFW’s details to record assistance.
            </p>
          )}
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="text-xs text-muted-foreground">
              {data.total.toLocaleString()} assistance entries · Page {data.query.page} of {pageCount}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" disabled={pending || data.query.page <= 1} onClick={() => navigate({ page: data.query.page - 1 })}>
                Previous
              </Button>
              <Button variant="outline" disabled={pending || data.query.page >= pageCount} onClick={() => navigate({ page: data.query.page + 1 })}>
                Next
              </Button>
            </div>
          </footer>
        </>
      )}
    </section>
  );
}

export function RecordOfwAssistance({
  record,
  onClose,
  onSaved,
}: {
  record: OfwDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [assistanceType, setAssistanceType] = useState("");
  const [providedOn, setProvidedOn] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  });
  const [details, setDetails] = useState("");
  const [outcome, setOutcome] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const running = useRef(false);
  const request = useRef<{ fingerprint: string; id: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (running.current) return;
    const values = {
      assistanceType,
      providedOn,
      details,
      outcome: outcome.trim() || null,
    };
    const fingerprint = JSON.stringify(values);
    if (!request.current || request.current.fingerprint !== fingerprint) {
      request.current = { fingerprint, id: crypto.randomUUID() };
    }
    const parsed = ofwAssistanceInput.safeParse({
      recordId: record.id,
      requestId: request.current.id,
      ...values,
    });
    if (!parsed.success) {
      setErrors(parsed.error.issues.map((issue) => `${issue.path.join(" · ")}: ${issue.message}`));
      return;
    }
    running.current = true;
    setSaving(true);
    setErrors([]);
    try {
      const result = await recordOfwAssistance(parsed.data);
      if (!result.ok) {
        setErrors([result.error]);
        toast.error(result.error);
        return;
      }
      toast.success("Assistance recorded.");
      onSaved();
    } catch {
      setErrors(["The save response is unavailable. Retry the same submission; duplicate requests are safely recognized."]);
    } finally {
      running.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="ofw-dialog sm:max-w-2xl" showCloseButton={!saving}>
        <DialogHeader>
          <RecordModalHeading intent="create">
            <DialogTitle>Record assistance</DialogTitle>
            <DialogDescription>
              Add a dated assistance entry for {record.document.profile.fullName}. The signed-in staff member is recorded automatically.
            </DialogDescription>
          </RecordModalHeading>
        </DialogHeader>
        <form className="contents" onSubmit={submit}>
          <div className="ofw-dialog-body grid gap-4">
            {errors.length > 0 && (
              <div role="alert" className="rounded-xl border border-destructive p-3 text-sm text-destructive">
                <ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul>
              </div>
            )}
            <label className="grid gap-1 text-sm font-medium">
              Assistance type
              <Input value={assistanceType} maxLength={160} required disabled={saving} onChange={(event) => setAssistanceType(event.target.value)} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Date provided
              <Input type="date" value={providedOn} required disabled={saving} onChange={(event) => setProvidedOn(event.target.value)} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Details
              <textarea className="min-h-28 rounded-md border border-input bg-background px-3 py-2 text-sm" value={details} maxLength={2000} required disabled={saving} onChange={(event) => setDetails(event.target.value)} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Outcome (optional)
              <textarea className="min-h-20 rounded-md border border-input bg-background px-3 py-2 text-sm" value={outcome} maxLength={1000} disabled={saving} onChange={(event) => setOutcome(event.target.value)} />
            </label>
            <p className="text-xs text-muted-foreground">
              Assistance entries are append-only and attributed to the staff account that records them.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving && <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
              {saving ? "Saving…" : "Record assistance"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

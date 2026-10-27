import { Skeleton } from "@/components/ui/skeleton";

/** Safe before authorization finishes: no identity, counts or record payload.
 * Kept outside the interactive table so route fallbacks need no table runtime. */
export function RecordsLoading({ label = "Loading records" }: { label?: string }) {
  return <div role="status" aria-label={label} aria-busy="true" className="rounded-lg border bg-card p-4">
    <p className="type-helper mb-4">{label}…</p>
    <div aria-hidden="true" className="grid gap-4">
      {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-8 w-full" />)}
    </div>
  </div>;
}

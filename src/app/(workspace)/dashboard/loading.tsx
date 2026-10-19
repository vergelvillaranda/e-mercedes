import { PageContentSkeleton } from "@/components/feedback/content-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() { return <div role="status" aria-label="Loading dashboard" className="space-y-4"><PageContentSkeleton /><section aria-label="Loading analytics charts" className="grid gap-4 lg:grid-cols-2">{[0, 1].map(key => <div key={key} className="rounded-xl border p-4"><Skeleton className="h-5 w-40" /><Skeleton className="mt-4 h-56 w-full" /></div>)}</section></div>; }

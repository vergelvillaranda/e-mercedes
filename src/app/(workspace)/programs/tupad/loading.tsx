import { RecordsLoading } from "@/components/records/records-loading";

export default function Loading() {
  // No records or profile information while the page's server guard is pending.
  return <RecordsLoading label="Loading TUPAD workspace" />;
}

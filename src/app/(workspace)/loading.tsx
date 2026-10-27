import { RecordsLoading } from "@/components/records/records-loading";

// Wraps nested layouts as well as pages. Private server guards still complete
// before any destination content or capabilities are returned.
export default function Loading() {
  return <RecordsLoading label="Opening workspace" />;
}

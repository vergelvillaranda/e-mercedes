import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/administration/audit-logs");

export default function Page() {
  return <ModulePlaceholder href="/administration/audit-logs" />;
}

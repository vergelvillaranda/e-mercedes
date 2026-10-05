import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/reports");

export default function Page() {
  return <ModulePlaceholder href="/reports" />;
}

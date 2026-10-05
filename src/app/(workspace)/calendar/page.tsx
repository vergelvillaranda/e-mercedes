import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/calendar");

export default function Page() {
  return <ModulePlaceholder href="/calendar" />;
}

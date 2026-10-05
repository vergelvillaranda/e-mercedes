import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/administration/settings");

export default function Page() {
  return <ModulePlaceholder href="/administration/settings" />;
}

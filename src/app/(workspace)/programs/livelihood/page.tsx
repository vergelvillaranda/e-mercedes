import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/programs/livelihood");

export default function Page() {
  return <ModulePlaceholder href="/programs/livelihood" />;
}

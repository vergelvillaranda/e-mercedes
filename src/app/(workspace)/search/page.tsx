import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/search");

export default function Page() {
  return <ModulePlaceholder href="/search" />;
}

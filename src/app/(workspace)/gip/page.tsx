import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/gip");

export default function Page() {
  return <ModulePlaceholder href="/gip" />;
}

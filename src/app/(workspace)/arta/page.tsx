import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/arta");

export default function Page() {
  return <ModulePlaceholder href="/arta" />;
}

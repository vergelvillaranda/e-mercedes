import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/programs/tesda");

export default function Page() {
  return <ModulePlaceholder href="/programs/tesda" />;
}

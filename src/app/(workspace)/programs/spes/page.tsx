import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/programs/spes");

export default function Page() {
  return <ModulePlaceholder href="/programs/spes" />;
}

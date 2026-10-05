import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/dashboard");

export default function Page() {
  return <ModulePlaceholder href="/dashboard" />;
}

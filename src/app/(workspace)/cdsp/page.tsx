import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/cdsp");

export default function Page() {
  return <ModulePlaceholder href="/cdsp" />;
}

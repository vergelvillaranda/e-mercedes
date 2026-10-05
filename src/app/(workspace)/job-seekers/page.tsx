import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/job-seekers");

export default function Page() {
  return <ModulePlaceholder href="/job-seekers" />;
}

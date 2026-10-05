import {
  getModuleMetadata,
  ModulePlaceholder,
} from "@/components/layout/module-placeholder";

export const metadata = getModuleMetadata("/job-referrals");

export default function Page() {
  return <ModulePlaceholder href="/job-referrals" />;
}

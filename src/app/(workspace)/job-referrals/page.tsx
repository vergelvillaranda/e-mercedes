import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getJobReferralDemoCapabilities } from "@/features/job-referrals/demo-capabilities";
import { JOB_REFERRALS_DEMO_RECORDS } from "@/features/job-referrals/demo-data.server";
import { JobReferralWorkspace } from "@/features/job-referrals/job-referral-workspace";

export const metadata = getModuleMetadata("/job-referrals");

export default async function Page() {
  const context = await requirePageAccess("/job-referrals");
  return <JobReferralWorkspace records={JOB_REFERRALS_DEMO_RECORDS} capabilities={getJobReferralDemoCapabilities(context)} />;
}

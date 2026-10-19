import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getJobSeekerDemoCapabilities } from "@/features/job-seekers/demo-capabilities";
import { JOB_SEEKERS_DEMO_RECORDS } from "@/features/job-seekers/demo-data.server";
import { JobSeekerWorkspace } from "@/features/job-seekers/job-seeker-workspace";

export const metadata = getModuleMetadata("/job-seekers");

export default async function Page() {
  const context = await requirePageAccess("/job-seekers");
  return <JobSeekerWorkspace records={JOB_SEEKERS_DEMO_RECORDS} capabilities={getJobSeekerDemoCapabilities(context)} />;
}

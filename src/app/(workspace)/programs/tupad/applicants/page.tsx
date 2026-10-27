import { requirePageAccess } from "@/lib/auth/server";
import { TupadManagementWorkspace } from "@/features/tupad/management/workspace";
import { loadHostedTupadRecords } from "@/features/tupad/management/live-records.server";
export const metadata={title:"TUPAD Applicants"};
export default async function Page(){await requirePageAccess("/programs/tupad/applicants");const records=await loadHostedTupadRecords("Applicants");return <TupadManagementWorkspace category="Applicants" initialRecords={records}/>;}

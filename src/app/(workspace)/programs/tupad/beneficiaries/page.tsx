import { requirePageAccess } from "@/lib/auth/server";
import { TupadManagementWorkspace } from "@/features/tupad/management/workspace";
import { loadHostedTupadRecords } from "@/features/tupad/management/live-records.server";
export const metadata={title:"TUPAD Beneficiaries"};
export default async function Page(){await requirePageAccess("/programs/tupad/beneficiaries");const records=await loadHostedTupadRecords("Beneficiaries");return <TupadManagementWorkspace category="Beneficiaries" initialRecords={records}/>;}

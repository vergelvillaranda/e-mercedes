import { requirePageAccess } from "@/lib/auth/server";
import { TupadManagementWorkspace } from "@/features/tupad/management/workspace";
import { loadTupadDirectory } from "@/features/tupad/management/live-records.server";
import { parseTupadDirectoryParams } from "@/features/tupad/management/read-model";
export const metadata={title:"TUPAD Beneficiaries"};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  await requirePageAccess("/programs/tupad/beneficiaries");
  const directoryPage=await loadTupadDirectory(parseTupadDirectoryParams("Beneficiaries",await searchParams));
  return <TupadManagementWorkspace category="Beneficiaries" initialRecords={directoryPage.records} directoryPage={directoryPage}/>;
}

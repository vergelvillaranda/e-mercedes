import { requirePageAccess } from "@/lib/auth/server";
import { TupadManagementWorkspace } from "@/features/tupad/management/workspace";
import { loadTupadDirectory, loadDeletedTupadApplicants } from "@/features/tupad/management/live-records.server";
import { parseTupadDirectoryParams } from "@/features/tupad/management/read-model";
export const metadata={title:"TUPAD Applicants"};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  await requirePageAccess("/programs/tupad/applicants");
  const params=await searchParams;
  const directoryPage=await loadTupadDirectory(parseTupadDirectoryParams("Applicants",params));
  const trashPage=await loadDeletedTupadApplicants(Number(params.trashPage??1));
  return <TupadManagementWorkspace category="Applicants" initialRecords={directoryPage.records} directoryPage={directoryPage} trashPage={trashPage}/>;
}

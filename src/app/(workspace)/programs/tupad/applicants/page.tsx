import { requirePageAccess } from "@/lib/auth/server";
import { TupadManagementWorkspace } from "@/features/tupad/management/workspace";
import { loadTupadDirectory, loadDeletedTupadApplicants, loadTupadCounts } from "@/features/tupad/management/live-records.server";
import { parseTupadDirectoryParams } from "@/features/tupad/management/read-model";
import { canPerformProgramOperation } from "@/lib/auth/policy";
export const metadata={title:"TUPAD Applicants"};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const context=await requirePageAccess("/programs/tupad/applicants");
  const params=await searchParams;
  const [directoryPage,trashPage,counts]=await Promise.all([loadTupadDirectory(parseTupadDirectoryParams("Applicants",params)),loadDeletedTupadApplicants(Number(params.trashPage??1)),loadTupadCounts().catch(()=>undefined)]);
  return <TupadManagementWorkspace counts={counts} category="Applicants" initialRecords={directoryPage.records} directoryPage={directoryPage} trashPage={trashPage} exportAllowed={canPerformProgramOperation(context,"TUPAD","tupad.export")}/>;
}

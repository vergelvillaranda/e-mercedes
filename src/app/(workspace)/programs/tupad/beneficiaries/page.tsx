import { requirePageAccess } from "@/lib/auth/server";
import { TupadManagementWorkspace } from "@/features/tupad/management/workspace";
import { loadTupadDirectory, loadTupadCounts } from "@/features/tupad/management/live-records.server";
import { parseTupadDirectoryParams } from "@/features/tupad/management/read-model";
import { canPerformProgramOperation } from "@/lib/auth/policy";
export const metadata={title:"TUPAD Beneficiaries"};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const context=await requirePageAccess("/programs/tupad/beneficiaries");
  const params=await searchParams;
  const [directoryPage,counts]=await Promise.all([loadTupadDirectory(parseTupadDirectoryParams("Beneficiaries",params)),loadTupadCounts().catch(()=>undefined)]);
  return <TupadManagementWorkspace counts={counts} category="Beneficiaries" initialRecords={directoryPage.records} directoryPage={directoryPage} exportAllowed={canPerformProgramOperation(context,"TUPAD","tupad.export")}/>;
}

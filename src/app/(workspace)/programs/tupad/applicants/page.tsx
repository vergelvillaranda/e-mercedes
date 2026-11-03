import { requirePageAccess } from "@/lib/auth/server";
import { TupadManagementWorkspace } from "@/features/tupad/management/workspace";
import { loadTupadDirectory } from "@/features/tupad/management/live-records.server";
import { parseTupadDirectoryParams } from "@/features/tupad/management/read-model";
export const metadata={title:"TUPAD Applicants"};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  await requirePageAccess("/programs/tupad/applicants");
  const directoryPage=await loadTupadDirectory(parseTupadDirectoryParams("Applicants",await searchParams));
  return <TupadManagementWorkspace category="Applicants" initialRecords={directoryPage.records} directoryPage={directoryPage}/>;
}

import { requirePageAccess } from "@/lib/auth/server";
import { parseTupadDirectoryParams } from "@/features/tupad/management/read-model";
import { loadHistoricalTupadDirectory } from "@/features/tupad/management/historical.server";
import { HistoricalTupadSession } from "@/features/tupad/management/historical-session";
import { TupadManagementWorkspace } from "@/features/tupad/management/workspace";
export const metadata={title:"Historical TUPAD · Read only"};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  await requirePageAccess("/programs/tupad/historical");
  const params=await searchParams;
  const category=params.directory==="Applicants"?"Applicants":"Beneficiaries";
  const page=await loadHistoricalTupadDirectory(parseTupadDirectoryParams(category,params));
  return <HistoricalTupadSession><TupadManagementWorkspace historical category={category} directoryPage={page}/></HistoricalTupadSession>;
}

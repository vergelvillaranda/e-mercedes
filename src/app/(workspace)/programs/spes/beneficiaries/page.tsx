import { loadSpesCounts } from "@/features/spes/persistence/insights.server";
import { loadSpesDirectory } from "@/features/spes/persistence/live.server";
import { LiveSpesWorkspace } from "@/features/spes/live-workspace";
export const metadata={title:"SPES Beneficiaries"};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const params=await searchParams;
  const [page,counts]=await Promise.all([loadSpesDirectory("Beneficiaries",params),loadSpesCounts().catch(()=>undefined)]);
  return <LiveSpesWorkspace counts={counts} page={page}/>;
}

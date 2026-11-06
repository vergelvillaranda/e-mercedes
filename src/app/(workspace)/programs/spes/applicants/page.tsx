import { loadSpesDirectory } from "@/features/spes/persistence/live.server";
import { LiveSpesWorkspace } from "@/features/spes/live-workspace";
export const metadata={title:"SPES Applicants"};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  return <LiveSpesWorkspace page={await loadSpesDirectory("Applicants",await searchParams)}/>;
}

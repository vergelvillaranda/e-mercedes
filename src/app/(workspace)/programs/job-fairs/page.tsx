import {JobFairUnavailable} from '@/features/job-fairs/unavailable';
import {requirePageAccess} from '@/lib/auth/server';
import {JobFairsWorkspace} from '@/features/job-fairs/workspace';
import {parseJobFairParams,readJobFairPage} from '@/features/job-fairs/data.server';
export const metadata={title:'Job Fairs Management'};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 await requirePageAccess('/programs/job-fairs');
 const page=await Promise.resolve().then(async()=>readJobFairPage(parseJobFairParams(await searchParams))).catch(()=>null);
 if(!page)return <JobFairUnavailable/>;
 return <div className="grid min-w-0 grid-cols-1 gap-8"><JobFairsWorkspace page={page}/><section className="rounded-2xl border bg-card/70 p-5" aria-label="Calendar availability"><h2 className="font-semibold">Calendar of Activities</h2><p className="mt-2 text-sm text-muted-foreground">Calendar saving is not yet available. Historical applicants remain unlinked: the source workbook provides no event date or venue.</p></section></div>;
}

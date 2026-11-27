import {Suspense} from 'react';
import {requirePageAccess} from '@/lib/auth/server';
import {Skeleton} from '@/components/ui/skeleton';
import {readChildLaborPage} from '@/features/child-labor/service.server';
import {ChildLaborWorkspace} from '@/features/child-labor/workspace';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){const context=await requirePageAccess('/programs/child-labor');const params=await searchParams;return <Suspense fallback={<Skeleton className="h-96 w-full"/>}><Directory context={context} params={params}/></Suspense>;}
async function Directory({context,params}:{context:Awaited<ReturnType<typeof requirePageAccess>>;params:Record<string,string|string[]|undefined>}){let page;try{page=await readChildLaborPage(context,params);}catch{}if(page)return <ChildLaborWorkspace page={page}/>;return <section role="alert" className="rounded-2xl border bg-card p-6"><h1 className="font-heading text-xl font-semibold">Child Labor records unavailable</h1><p>Access, storage, or filters could not be verified. No sample records are displayed.</p><a className="underline" href="/programs/child-labor">Retry directory</a></section>;}

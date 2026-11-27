'use client';
import {useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {TriangleAlert,RotateCcw} from 'lucide-react';
import {NavigationLink} from '@/components/layout/navigation-link';
import {Button} from '@/components/ui/button';
export function JobFairUnavailable(){const router=useRouter(),[pending,start]=useTransition();return <section className="rounded-2xl border bg-card p-6"><TriangleAlert className="mb-3 size-7 text-primary" aria-hidden="true"/><h1 className="text-2xl font-bold">Job Fairs Management</h1><p role="alert" className="my-3 max-w-lg text-sm leading-relaxed text-muted-foreground">Applicant records could not be loaded. Retry the request or clear filters. No demonstration records are substituted.</p><div className="flex flex-wrap gap-3"><Button disabled={pending} onClick={()=>start(()=>router.refresh())}><RotateCcw className={pending?'animate-spin':''}/>{pending?'Retrying…':'Retry records'}</Button><NavigationLink href="/programs/job-fairs" className="inline-flex items-center text-sm underline underline-offset-4">Clear filters</NavigationLink></div></section>;}

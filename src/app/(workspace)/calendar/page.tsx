import {Suspense} from 'react';
import {getModuleMetadata} from '@/components/layout/module-placeholder';
import {PageHeader} from '@/components/layout/page-header';
import {Skeleton} from '@/components/ui/skeleton';
import {requirePageAccess} from '@/lib/auth/server';
import type {AuthorizationContext} from '@/lib/auth/types';
import {loadOfficeCalendar} from '@/features/dashboard/calendar.server';
import {OfficeCalendar} from '@/features/dashboard/office-calendar';
import {reportingPeriod} from '@/features/dashboard/dates';
import '@/features/dashboard/command-center.css';
export const metadata=getModuleMetadata('/calendar');
export default async function Page(){const context=await requirePageAccess('/calendar');return <div className="command-center"><PageHeader title="Calendar of Activities" description="Office schedule · Asia/Manila"/><div className="mx-auto w-full max-w-3xl"><Suspense fallback={<Skeleton className="h-96 w-full"/>}><CalendarContent context={context}/></Suspense></div></div>;}
async function CalendarContent({context}:{context:AuthorizationContext}){const period=reportingPeriod();return <OfficeCalendar initial={await loadOfficeCalendar(context,period.month)} period={period.month} today={period.today}/>;}

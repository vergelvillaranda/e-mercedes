"use client";
import dynamic from "next/dynamic";
import {Skeleton} from "@/components/ui/skeleton";
import {AvailabilityState} from "./presentation";
import type {Availability,CategoryPoint,TrendPoint} from "./model";
const loading=()=> <div role="status" aria-label="Loading chart" className="cc-panel p-5"><Skeleton className="h-5 w-36"/><Skeleton className="mt-5 h-56 w-full"/></div>;
const MonthlyTrends=dynamic(()=>import('./analytics-charts').then(m=>m.MonthlyTrends),{ssr:false,loading});
const CategoryChart=dynamic(()=>import('./analytics-charts').then(m=>m.CategoryChart),{ssr:false,loading});
export function CommandTrends({data,programs}:{data:Availability<readonly TrendPoint[]>;programs:string[]}){
 if(data.state!=='available')return <section className="cc-panel p-5"><h2 className="mb-4">Monthly Applicant Trends</h2><AvailabilityState data={data}/></section>;
 return <MonthlyTrends data={data} description={`${programs.join(' + ')} · Last six months. Manual applicant creation dates in Asia/Manila; imports with unknown application dates are excluded.`}/>;
}
export function CommandCategories({data}:{data:Availability<readonly CategoryPoint[]>}){
 if(data.state!=='available')return <section className="cc-panel p-5"><h2 className="mb-4">Applications by Category</h2><AvailabilityState data={data}/></section>;
 return <CategoryChart data={data} description="Current Applicants directories, by program · all source years. Source records, not unique people. Only accessible, available programs are included."/>;
}

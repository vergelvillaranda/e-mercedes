"use client";

import { usePathname } from "next/navigation";
import { CardSkeleton, PageContentSkeleton } from "@/components/feedback/content-skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { ProgramManagementHeader } from "@/components/records/program-management";
import { RecordsLoading } from "@/components/records/records-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { getNavigationContext } from "@/config/navigation";

/** Public route structure only: safe while session, grants and records are pending. */
export function ProgramDirectoryLoading({ program, directory }: {
  program: "TUPAD" | "SPES";
  directory: "Applicants" | "Beneficiaries";
}) {
  const base = `/programs/${program.toLowerCase()}`;
  return <div data-route-loading={`${base}/${directory.toLowerCase()}`} aria-busy="true" className="program-management space-y-5">
    <ProgramManagementHeader program={program} directory={directory} statistics={[]}
      description={program === "TUPAD" ? "Tulong Panghanapbuhay sa Ating Disadvantaged/Displaced Workers" : "Special Program for the Employment of Students"}
      href={view => `${base}/${view.toLowerCase()}`}
      statisticsSlot={<>{[0, 1, 2, 3].map(key => <div key={key} className="program-statistic" aria-hidden="true"><Skeleton className="size-10 rounded-xl"/><div className="grid gap-2"><Skeleton className="h-3 w-20"/><Skeleton className="h-7 w-14"/></div></div>)}</>}/>
    <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><Skeleton className="h-11 lg:col-span-2"/>{[0, 1, 2].map(key => <Skeleton key={key} className="h-11"/>)}</div>
    <RecordsLoading label={`Loading ${program} ${directory.toLowerCase()}`}/>
  </div>;
}

export function DashboardLoading() {
  return <div data-route-loading="/dashboard" aria-busy="true" className="space-y-5">
    <PageHeader title="Office Command Center" description="PESO Mercedes · Loading your authorized office overview."/>
    <Skeleton aria-hidden="true" className="h-28 w-full rounded-2xl"/>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map(key => <CardSkeleton key={key}/>)}</div>
  </div>;
}

export function WorkspaceLoading({ path: explicitPath, program }: { path?: string; program?: "TUPAD" | "SPES" }) {
  const pathname = usePathname();
  const path = explicitPath ?? pathname;
  const currentProgram = program ?? (path.startsWith("/programs/tupad") ? "TUPAD" : path.startsWith("/programs/spes") ? "SPES" : null);
  if(path==="/programs/job-fairs")return <div data-route-loading={path} className="space-y-5"><PageHeader title="Job Fairs Management" description="Job Fair Applicant Records"/><RecordsLoading label="Loading Job Fair applicants"/></div>;
  if (currentProgram) return <ProgramDirectoryLoading program={currentProgram} directory={path.endsWith("/applicants") ? "Applicants" : "Beneficiaries"}/>;
  if (path === "/dashboard") return <DashboardLoading/>;
  const title = getNavigationContext(path)?.item.label ?? "Workspace";
  return <div data-route-loading={path} aria-busy="true" className="space-y-5"><PageHeader title={title} description="Loading authorized content…"/><PageContentSkeleton/></div>;
}

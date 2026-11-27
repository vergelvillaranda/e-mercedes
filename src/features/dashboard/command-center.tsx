import {Suspense,type ReactNode} from "react";
import Link from "next/link";
import { NavigationLink } from "@/components/layout/navigation-link";
import {LayoutDashboard,CalendarDays,UsersRound,BriefcaseBusiness,GitPullRequest,ClipboardList,ShieldCheck,HandCoins,ArrowUpRight,FileCheck2,Building2,GraduationCap,HeartHandshake,Activity,Clock3,Database,LockKeyhole} from "lucide-react";
import {Skeleton} from "@/components/ui/skeleton";
import {hasPermission} from "@/lib/auth/policy";
import type {AuthorizationContext} from "@/lib/auth/types";
import {getCommandMetrics,getApplicantSeries,getCommandActivity} from "./command-data.server";
import {loadOfficeCalendar} from "./calendar.server";
import {reportingPeriod,monthLabel} from "./dates";
import {OfficeCalendar} from "./office-calendar";
import {CommandTrends,CommandCategories} from "./command-analytics";
import {LmiViewer} from "./lmi-viewer";
import type {CommandMetrics,ApplicantSeries,CalendarState} from "./command-model";
import "./command-center.css";

const number=(value:number|null)=>value===null?'—':value.toLocaleString('en-US');
export function CommandSkeleton({cards=1}:{cards?:number}){return <div role="status" aria-label="Loading verified dashboard data" className={cards>1?'cc-core-grid':''}>{Array.from({length:cards},(_,i)=><div className="cc-panel p-5" key={i}><Skeleton className="h-5 w-24"/><Skeleton className="mt-4 h-8 w-16"/><Skeleton className="mt-3 h-3 w-full"/></div>)}</div>;}

export function CommandCenter({context}:{context:AuthorizationContext}){
 const period=reportingPeriod();
 const metrics=getCommandMetrics(context),series=getApplicantSeries(context,period.month),activity=getCommandActivity(context),calendar=loadOfficeCalendar(context,period.month);
 return <div className="command-center">
  <header className="cc-heading"><div className="cc-title"><span className="cc-emblem"><LayoutDashboard aria-hidden="true"/></span><div><p className="cc-eyebrow">PESO MERCEDES</p><h1>Office Command Center</h1><p>Your programs, people and office priorities. One clear view.</p></div></div><span className="cc-live-label"><span/>Authorized office overview</span></header>
  <section className="cc-report" aria-label="Reporting period"><div className="cc-report-label"><span className="cc-report-icon"><CalendarDays aria-hidden="true"/></span><div><p className="cc-eyebrow">CURRENT REPORTING PERIOD</p><h2>{monthLabel(period.month)}</h2><p>Asia/Manila · Monday–Friday</p></div></div><dl>{[["Working days",period.total],["Days elapsed",period.elapsed],["Days remaining",period.remaining]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><div className="cc-month-progress"><div><span>Month progress</span><strong>{period.progress}%</strong></div><div role="progressbar" aria-label="Elapsed working days" aria-valuenow={period.elapsed} aria-valuemin={0} aria-valuemax={period.total}><span style={{width:period.progress+'%'}}/></div><p>Today included. Holidays and closures are not deducted.</p></div></section>
  <section aria-label="Core program statistics"><div className="cc-section-title"><h2>Office at a glance</h2><p>Verified values. Unconnected services stay clearly unavailable.</p></div><Suspense fallback={<CommandSkeleton cards={6}/>}><CoreStatistics data={series}/></Suspense></section>
  <Suspense fallback={<CommandSkeleton/>}><ProgramOverview data={metrics}/></Suspense>
  <div className="cc-office-grid"><LmiViewer allowed={hasPermission(context,'reports.view')} presentation="command"/><Suspense fallback={<CommandSkeleton/>}><CalendarSection data={calendar} period={period.month} today={period.today}/></Suspense></div>
  <div className="cc-analytics-grid"><Suspense fallback={<CommandSkeleton/>}><TrendsSection data={series}/></Suspense><Suspense fallback={<CommandSkeleton/>}><CategoriesSection data={metrics}/></Suspense><Suspense fallback={<CommandSkeleton/>}><RecentSection data={activity}/></Suspense></div>
  <Suspense fallback={<CommandSkeleton cards={4}/>}><SpecialPrograms data={metrics}/></Suspense>
  <footer className="cc-footer"><ShieldCheck aria-hidden="true"/><p>Permission-scoped PostgreSQL data. Source classifications are preserved; no outcome or payment is inferred.</p><span>Asia/Manila</span></footer>
 </div>;
}
function MetricCard({label,value,note,icon,available=false}:{label:string;value?:number|null;note:string;icon:ReactNode;available?:boolean}){
 return <article className="cc-metric cc-panel"><div className="cc-metric-top"><span className="cc-small-icon">{icon}</span><span className="cc-metric-badge">{available?'Database':'Not connected'}</span></div><h3>{label}</h3><strong className={available?'cc-metric-value':'cc-metric-unavailable'}>{available?number(value??null):'Not yet available'}</strong><p>{note}</p></article>;
}
async function CoreStatistics({data}:{data:Promise<ApplicantSeries>}){const series=await data;return <div className="cc-core-grid">
 <MetricCard label="Total Job Seekers" icon={<UsersRound/>} note="Live registration source not connected."/>
 <MetricCard label="Active Vacancies" icon={<BriefcaseBusiness/>} note="Verified vacancy inventory not connected."/>
 <MetricCard label="Pending Referrals" icon={<GitPullRequest/>} note="Live referral workflow not connected."/>
 <MetricCard label="TUPAD Applicants (This Month)" icon={<ClipboardList/>} value={series.tupadThisMonth} available={series.tupadThisMonth!==null} note="Manual applications added this month. Imports excluded; deleted records excluded."/>
 <MetricCard label="ARTA Compliance %" icon={<ShieldCheck/>} note="Compliance formula and source need approval."/>
 <MetricCard label="Livelihood Pending" icon={<HandCoins/>} note="Live livelihood application source not connected."/>
 </div>;}
async function ProgramOverview({data}:{data:Promise<CommandMetrics>}){const {programs}=await data;return <section className="cc-program-overview" aria-label="Program Overview"><div><span className="cc-eyebrow">PROGRAM OVERVIEW</span><p>Current directories · all source years</p></div><div className="cc-program-values">{programs.length?programs.map(program=><NavigationLink key={program.program} href={`/programs/${program.program.toLowerCase()}/applicants`}><span className="cc-small-icon">{program.program==='SPES'?<GraduationCap/>:<ClipboardList/>}</span><div><strong>{program.program}</strong><p><b>{number(program.applicants)}</b> applicants <span>·</span> <b>{number(program.beneficiaries)}</b> beneficiaries</p></div><ArrowUpRight aria-hidden="true"/></NavigationLink>):<p className="text-sm">No program directories are available for this account.</p>}</div><span className="cc-source-label"><Database aria-hidden="true"/>Records, not unique people</span></section>;}
async function CalendarSection({data,period,today}:{data:Promise<CalendarState>;period:string;today:string}){return <OfficeCalendar initial={await data} period={period} today={today}/>;}
async function TrendsSection({data}:{data:Promise<ApplicantSeries>}){const result=await data;return <CommandTrends data={result.trends} programs={result.programs}/>;}
async function CategoriesSection({data}:{data:Promise<CommandMetrics>}){return <CommandCategories data={(await data).categories}/>;}
async function RecentSection({data}:{data:ReturnType<typeof getCommandActivity>}){const {events,unavailable}=await data;return <section className="cc-panel cc-recent"><header className="cc-panel-heading"><div><span className="cc-eyebrow">SYSTEM HISTORY</span><h2><Activity aria-hidden="true"/>Recent Activity</h2></div><span className="cc-live-pill">Recorded</span></header>{events.length?<ol>{events.map(event=><li key={event.id}><span className="cc-feed-icon"><FileCheck2 aria-hidden="true"/></span><div><Link href={event.href} prefetch={false}>{event.title}</Link><p>{event.program} · {event.actor}</p><time dateTime={event.occurredAt}><Clock3 aria-hidden="true"/>{new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(event.occurredAt))}</time></div></li>)}</ol>:<div className="cc-empty-small"><Activity aria-hidden="true"/><p>{unavailable?'Activity history is temporarily unavailable.':'No recorded activity is available for your program access.'}</p></div>}<p className="cc-section-footnote"><LockKeyhole aria-hidden="true"/>Only events within your program permissions.</p></section>;}
async function SpecialPrograms({data}:{data:Promise<CommandMetrics>}){const spes=(await data).programs.find(p=>p.program==='SPES');return <section aria-label="Special Programs"><div className="cc-section-title"><h2>Special Programs</h2><p>Program measures, with their source and scope made clear.</p></div><div className="cc-special-grid"><MetricCard label="Local Registration Authentication" icon={<FileCheck2/>} note="Metric definition and verified source pending."/><MetricCard label="Special Recruitment Authentication" icon={<Building2/>} note="Metric definition and verified source pending."/><MetricCard label="Community Dev. Support" icon={<HeartHandshake/>} note="Verified community program source not connected."/><MetricCard label="Scholarship/SPES" icon={<GraduationCap/>} value={spes?.beneficiaries} available={spes?.beneficiaries!=null} note="SPES beneficiary records · all source years. Not a count of awards or placements."/></div></section>;}

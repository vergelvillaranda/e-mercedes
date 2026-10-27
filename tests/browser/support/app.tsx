import { DashboardWorkspace } from "../../../src/features/dashboard/dashboard-workspace";
import { CalendarWorkspace } from "../../../src/features/calendar/calendar-workspace";
import { SearchWorkspace } from "../../../src/features/search/search-workspace";
import { ReportsWorkspace } from "../../../src/features/reports/reports-workspace";
import { ProfileWorkspace } from "../../../src/features/profile/profile-workspace";
import { UsersWorkspace } from "../../../src/features/users/users-workspace";
import UsersLoading from "../../../src/app/(workspace)/administration/users/loading";
import UsersError from "../../../src/app/(workspace)/administration/users/error";
import { SettingsWorkspace } from "../../../src/features/settings/settings-workspace";
import SettingsLoading from "../../../src/app/(workspace)/administration/settings/loading";
import SettingsError from "../../../src/app/(workspace)/administration/settings/error";
import type { OwnProfileSummary } from "../../../src/features/profile/model";
import ProfileLoading from "../../../src/app/(workspace)/profile/loading";
import ProfileError from "../../../src/app/(workspace)/profile/error";
import ReportsLoading from "../../../src/app/(workspace)/reports/loading";
import ReportsError from "../../../src/app/(workspace)/reports/error";
import type { ReportScope } from "../../../src/features/reports/model";
import { Topbar } from "../../../src/components/layout/topbar";
import { Toaster } from "../../../src/components/ui/sonner";
import SearchLoading from "../../../src/app/(workspace)/search/loading";
import SearchError from "../../../src/app/(workspace)/search/error";
import type { SearchModule } from "../../../src/features/search/model";
import CalendarLoading from "../../../src/app/(workspace)/calendar/loading";
import CalendarError from "../../../src/app/(workspace)/calendar/error";
import type { DashboardSnapshot } from "../../../src/features/dashboard/model";
import DashboardLoading from "../../../src/app/(workspace)/dashboard/loading";
import DashboardError from "../../../src/app/(workspace)/dashboard/error";
import { DashboardComponentsFixture } from "./dashboard-components";
import { createRoot } from "react-dom/client";
import { LoginForm } from "../../../src/app/login/login-form";
import { Button } from "../../../src/components/ui/button";
import { logout } from "./browser-action";
import { TupadWorkspace } from "../../../src/features/tupad/tupad-workspace";
import { SpesWorkspace } from "../../../src/features/spes/spes-workspace";
import { LivelihoodWorkspace } from "../../../src/features/livelihood/livelihood-workspace";
import { GipWorkspace } from "../../../src/features/gip/gip-workspace";
import { ArtaWorkspace } from "../../../src/features/arta/arta-workspace";
import { CdspWorkspace } from "../../../src/features/cdsp/cdsp-workspace";
import { OfwWorkspace } from "../../../src/features/ofw/ofw-workspace";
import { TesdaWorkspace } from "../../../src/features/tesda/tesda-workspace";
import { JobSeekerWorkspace } from "../../../src/features/job-seekers/job-seeker-workspace";
import { JobReferralWorkspace } from "../../../src/features/job-referrals/job-referral-workspace";
import TesdaError from "../../../src/app/(workspace)/programs/tesda/error";
import JobSeekerError from "../../../src/app/(workspace)/job-seekers/error";
import JobReferralError from "../../../src/app/(workspace)/job-referrals/error";
import type { TesdaDemoRecord } from "../../../src/features/tesda/demo-records";
import type { JobSeekerDemoRecord } from "../../../src/features/job-seekers/demo-records";
import type { JobReferralDemoRecord } from "../../../src/features/job-referrals/demo-records";
import type { TesdaDemoCapabilities } from "../../../src/features/tesda/demo-capabilities";
import type { JobSeekerDemoCapabilities } from "../../../src/features/job-seekers/demo-capabilities";
import type { JobReferralDemoCapabilities } from "../../../src/features/job-referrals/demo-capabilities";
import OfwError from "../../../src/app/(workspace)/programs/ofw/error";
import type { OfwDemoRecord } from "../../../src/features/ofw/demo-records";
import type { OfwDemoCapabilities } from "../../../src/features/ofw/demo-capabilities";
import { RecordsLoading } from "../../../src/components/records/records-loading";
import LivelihoodError from "../../../src/app/(workspace)/programs/livelihood/error";
import GipError from "../../../src/app/(workspace)/gip/error";
import ArtaError from "../../../src/app/(workspace)/arta/error";
import CdspError from "../../../src/app/(workspace)/cdsp/error";
import { RecordComponentsFixture } from "./record-components";
import type { TupadDemoRecord } from "../../../src/features/tupad/demo-records";
import type { TupadDemoCapabilities } from "../../../src/features/tupad/demo-capabilities";
import type { SpesDemoRecord } from "../../../src/features/spes/demo-records";
import type { SpesDemoCapabilities } from "../../../src/features/spes/demo-capabilities";
import type { LivelihoodDemoRecord } from "../../../src/features/livelihood/demo-records";
import type { GipDemoRecord } from "../../../src/features/gip/demo-records";
import type { ArtaDemoRecord } from "../../../src/features/arta/demo-records";
import type { CdspDemoRecord } from "../../../src/features/cdsp/demo-records";
import type { LivelihoodDemoCapabilities } from "../../../src/features/livelihood/demo-capabilities";
import type { GipDemoCapabilities } from "../../../src/features/gip/demo-capabilities";
import type { ArtaDemoCapabilities } from "../../../src/features/arta/demo-capabilities";
import type { CdspDemoCapabilities } from "../../../src/features/cdsp/demo-capabilities";

// Synthetic fixture shell only. LoginForm/Button/Input/Label and tokens are
// actual unchanged production components. Protected views are test markers,
// NOT real dashboard/business UI or a compiled Next RSC application.
const boot = document.getElementById("r03-root")!;
const toastRoot = document.createElement("div"); document.body.appendChild(toastRoot); createRoot(toastRoot).render(<Toaster />);
const view = boot.dataset.view;
const ownProfile:OwnProfileSummary|null=JSON.parse(document.getElementById("r03-own-profile")?.textContent||"null");
const usersSnapshot:Parameters<typeof UsersWorkspace>[0]|null=JSON.parse(document.getElementById("r03-users-snapshot")?.textContent||"null");
const reportScope:ReportScope=JSON.parse(document.getElementById("r03-report-scope")?.textContent||'{"programs":[],"generate":false,"export":false,"lmi":false}');
const searchModules:readonly SearchModule[]=JSON.parse(document.getElementById("r03-search-modules")?.textContent||"[]");
const calendarSnapshot: Parameters<typeof CalendarWorkspace>[0] | null = JSON.parse(document.getElementById("r03-calendar-snapshot")?.textContent || "null");
const dashboardSnapshot:DashboardSnapshot|null=JSON.parse(document.getElementById("r03-dashboard-snapshot")?.textContent||"null");
const records: readonly TupadDemoRecord[] = JSON.parse(document.getElementById("r03-tupad-records")?.textContent || "[]");
const capabilities: TupadDemoCapabilities = JSON.parse(document.getElementById("r03-tupad-capabilities")?.textContent || '{"view":false,"create":false,"update":false}');
const spesRecords: readonly SpesDemoRecord[] = JSON.parse(document.getElementById("r03-spes-records")?.textContent || "[]");
const spesCapabilities: SpesDemoCapabilities = JSON.parse(document.getElementById("r03-spes-capabilities")?.textContent || '{"view":false,"create":false,"update":false}');
const livelihoodRecords: readonly LivelihoodDemoRecord[] = JSON.parse(document.getElementById("r03-livelihood-records")?.textContent || "[]");
const gipRecords: readonly GipDemoRecord[] = JSON.parse(document.getElementById("r03-gip-records")?.textContent || "[]");
const artaRecords: readonly ArtaDemoRecord[] = JSON.parse(document.getElementById("r03-arta-records")?.textContent || "[]");
const cdspRecords: readonly CdspDemoRecord[] = JSON.parse(document.getElementById("r03-cdsp-records")?.textContent || "[]");
const livelihoodCapabilities: LivelihoodDemoCapabilities = JSON.parse(document.getElementById("r03-livelihood-capabilities")?.textContent || '{"view":false,"create":false,"update":false}');
const gipCapabilities: GipDemoCapabilities = JSON.parse(document.getElementById("r03-gip-capabilities")?.textContent || '{"view":false,"create":false,"update":false}');
const artaCapabilities: ArtaDemoCapabilities = JSON.parse(document.getElementById("r03-arta-capabilities")?.textContent || '{"view":false,"create":false,"update":false}');
const cdspCapabilities: CdspDemoCapabilities = JSON.parse(document.getElementById("r03-cdsp-capabilities")?.textContent || '{"view":false,"create":false,"update":false}');
const ofwRecords: readonly OfwDemoRecord[] = JSON.parse(document.getElementById("r03-ofw-records")?.textContent || "[]");
const ofwCapabilities: OfwDemoCapabilities = JSON.parse(document.getElementById("r03-ofw-capabilities")?.textContent || '{"view":false,"create":false,"update":false}');
const tesdaRecords: readonly TesdaDemoRecord[] = JSON.parse(document.getElementById("r03-tesda-records")?.textContent || "[]");
const jobSeekerRecords: readonly JobSeekerDemoRecord[] = JSON.parse(document.getElementById("r03-job-seekers-records")?.textContent || "[]");
const jobReferralRecords: readonly JobReferralDemoRecord[] = JSON.parse(document.getElementById("r03-job-referrals-records")?.textContent || "[]");
const tesdaCapabilities: TesdaDemoCapabilities = JSON.parse(document.getElementById("r03-tesda-capabilities")?.textContent || '{"view":false,"create":false,"update":false}');
const jobSeekerCapabilities: JobSeekerDemoCapabilities = JSON.parse(document.getElementById("r03-job-seekers-capabilities")?.textContent || '{"view":false,"create":false,"update":false}');
const jobReferralCapabilities: JobReferralDemoCapabilities = JSON.parse(document.getElementById("r03-job-referrals-capabilities")?.textContent || '{"view":false,"create":false,"update":false}');
createRoot(boot).render(view==="dashboard-components"?<DashboardComponentsFixture/>:view==="dashboard"&&(dashboardSnapshot||new URLSearchParams(location.search).has("loading")||new URLSearchParams(location.search).has("error"))?<main className="page-container">{new URLSearchParams(location.search).has("loading")?<DashboardLoading/>:new URLSearchParams(location.search).has("error")?<DashboardError reset={()=>{location.search="";}}/>:<DashboardWorkspace snapshot={dashboardSnapshot!}/>}<nav aria-label="Synthetic fixture program navigation">{dashboardSnapshot?.core.some(metric=>metric.key==="tupad")&&<a href="/programs/tupad" className="text-primary underline">TUPAD demonstration workspace</a>}</nav><Button className="mt-5" onClick={()=>void logout()}>Sign out</Button></main>:view === "tupad" ? <main className="page-container"><TupadWorkspace records={records} capabilities={capabilities} /></main> :
  view === "search" ? <><Topbar pathname="/search" mobileTrigger={null} user={{fullName:"Fictional Search Operator",username:"search.synthetic",roleName:"Synthetic fixture"}} allowedHrefs={["/search"]}/><main className="page-container">{new URLSearchParams(location.search).has("loading") ? <SearchLoading/> : new URLSearchParams(location.search).has("error") ? <SearchError reset={()=>{location.search="";}}/> : <SearchWorkspace modules={searchModules}/>}</main></> :
  view === "settings" ? <><Topbar pathname="/administration/settings" mobileTrigger={null} user={{fullName:"Fictional Settings Operator",username:"settings.synthetic",roleName:"Synthetic fixture"}} allowedHrefs={["/administration/settings"]}/><main className="page-container">{new URLSearchParams(location.search).has("loading")?<SettingsLoading/>:new URLSearchParams(location.search).has("error")?<SettingsError reset={()=>{location.search="";}}/>:<SettingsWorkspace/>}</main></> :
  view === "users" ? <main className="page-container">{new URLSearchParams(location.search).has("loading")?<UsersLoading/>:new URLSearchParams(location.search).has("error")?<UsersError reset={()=>{location.search="";}}/>:usersSnapshot?<UsersWorkspace {...usersSnapshot}/>:<p role="alert">User administration unavailable.</p>}</main> :
  view === "profile" ? <><Topbar pathname="/profile" mobileTrigger={null} user={{fullName:"Fictional Account Operator",username:"profile.synthetic",roleName:"Synthetic fixture"}} allowedHrefs={[]}/><main className="page-container">{new URLSearchParams(location.search).has("loading")?<ProfileLoading/>:new URLSearchParams(location.search).has("error")?<ProfileError reset={()=>{location.search="";}}/>:<ProfileWorkspace account={ownProfile}/>}</main></> :
  view === "reports" ? <main className="page-container">{new URLSearchParams(location.search).has("loading")?<ReportsLoading/>:new URLSearchParams(location.search).has("error")?<ReportsError reset={()=>{location.search="";}}/>:<ReportsWorkspace scope={reportScope} currentMonth="2026-10"/>}</main> :
  view === "calendar" ? <main className="page-container">{new URLSearchParams(location.search).has("loading") ? <CalendarLoading/> : new URLSearchParams(location.search).has("error") ? <CalendarError reset={()=>{ location.search=""; }}/> : calendarSnapshot ? <CalendarWorkspace {...calendarSnapshot}/> : <p role="alert">Calendar unavailable.</p>}</main> :
  view === "spes" ? <main className="page-container"><SpesWorkspace records={spesRecords} capabilities={spesCapabilities} /></main> :
  view === "tesda" ? <main className="page-container">{new URLSearchParams(location.search).has("loading") ? <RecordsLoading label="Loading TESDA records" /> : new URLSearchParams(location.search).has("error") ? <TesdaError reset={() => { location.search = ""; }} /> : <TesdaWorkspace records={tesdaRecords} capabilities={tesdaCapabilities} />}</main> :
  view === "job-seekers" ? <main className="page-container">{new URLSearchParams(location.search).has("loading") ? <RecordsLoading label="Loading Job Seekers records" /> : new URLSearchParams(location.search).has("error") ? <JobSeekerError reset={() => { location.search = ""; }} /> : <JobSeekerWorkspace records={jobSeekerRecords} capabilities={jobSeekerCapabilities} />}</main> :
  view === "job-referrals" ? <main className="page-container">{new URLSearchParams(location.search).has("loading") ? <RecordsLoading label="Loading Job Referrals records" /> : new URLSearchParams(location.search).has("error") ? <JobReferralError reset={() => { location.search = ""; }} /> : <JobReferralWorkspace records={jobReferralRecords} capabilities={jobReferralCapabilities} />}</main> :
  view === "ofw" ? <main className="page-container">{new URLSearchParams(location.search).has("loading") ? <RecordsLoading label="Loading OFW records" /> : new URLSearchParams(location.search).has("error") ? <OfwError reset={() => { location.search = ""; }} /> : <OfwWorkspace records={ofwRecords} capabilities={ofwCapabilities} />}</main> :
  view === "livelihood" ? <main className="page-container">{new URLSearchParams(location.search).has("loading") ? <RecordsLoading label="Loading Livelihood records" /> : new URLSearchParams(location.search).has("error") ? <LivelihoodError reset={() => { location.search = ""; }} /> : <LivelihoodWorkspace records={livelihoodRecords} capabilities={livelihoodCapabilities} />}</main> :
  view === "gip" ? <main className="page-container">{new URLSearchParams(location.search).has("loading") ? <RecordsLoading label="Loading GIP records" /> : new URLSearchParams(location.search).has("error") ? <GipError reset={() => { location.search = ""; }} /> : <GipWorkspace records={gipRecords} capabilities={gipCapabilities} />}</main> :
  view === "arta" ? <main className="page-container">{new URLSearchParams(location.search).has("loading") ? <RecordsLoading label="Loading ARTA records" /> : new URLSearchParams(location.search).has("error") ? <ArtaError reset={() => { location.search = ""; }} /> : <ArtaWorkspace records={artaRecords} capabilities={artaCapabilities} />}</main> :
  view === "cdsp" ? <main className="page-container">{new URLSearchParams(location.search).has("loading") ? <RecordsLoading label="Loading CDSP records" /> : new URLSearchParams(location.search).has("error") ? <CdspError reset={() => { location.search = ""; }} /> : <CdspWorkspace records={cdspRecords} capabilities={cdspCapabilities} />}</main> :
  view === "records-components" ? <RecordComponentsFixture records={records} /> : view === "login" ?
  <main className="flex min-h-dvh items-center justify-center px-5 py-10">
    <section className="w-full max-w-sm" aria-labelledby="login-title">
      <header className="mb-7 border-b border-primary pb-5"><p className="text-xl font-semibold text-primary">e-PESO Mercedes</p>
        <p className="mt-1 text-sm text-muted-foreground">Public Employment Service Office</p></header>
      <h1 id="login-title" className="text-lg font-semibold">Sign in to your workspace</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">Synthetic R03 fixture — authorized office personnel only.</p>
      <LoginForm next={new URLSearchParams(window.location.search).get("next") || "/dashboard"} />
    </section>
  </main> : <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-6 py-12">
    <p className="text-sm font-medium text-primary">e-PESO Mercedes — synthetic fixture</p>
    <h1 className="text-2xl font-semibold">{view === "denied" ? "Access restricted" : "Synthetic protected dashboard"}</h1>
    {view === "denied" && <p>Your account does not have permission to access this area.</p>}
    {view !== "denied" && <p>Verified synthetic identity and ACTIVE application context accepted.</p>}
    {view !== "denied" && <a href="/programs/tupad" className="text-primary underline">TUPAD demonstration workspace</a>}
    {view !== "denied" && <a href="/programs/spes" className="text-primary underline">SPES demonstration workspace</a>}
    {view !== "denied" && <a href="/programs/livelihood" className="text-primary underline">Livelihood demonstration workspace</a>}
    {view !== "denied" && <a href="/gip" className="text-primary underline">GIP demonstration workspace</a>}
    {view !== "denied" && <a href="/arta" className="text-primary underline">ARTA demonstration workspace</a>}
    {view !== "denied" && <a href="/cdsp" className="text-primary underline">CDSP demonstration workspace</a>}
    {view !== "denied" && <a href="/programs/ofw" className="text-primary underline">OFW demonstration workspace</a>}
    {view !== "denied" && <a href="/programs/tesda" className="text-primary underline">TESDA demonstration workspace</a>}
    {view !== "denied" && <a href="/job-seekers" className="text-primary underline">Job Seekers demonstration workspace</a>}
    {view !== "denied" && <a href="/job-referrals" className="text-primary underline">Job Referrals demonstration workspace</a>}
    <Button onClick={() => void logout()}>Sign out</Button>
  </main>);

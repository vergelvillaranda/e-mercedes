import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, ClipboardList, GraduationCap, HardHat, Hash, HelpCircle, Users } from "lucide-react";
import { NavigationPending } from "@/components/layout/navigation-pending";
import "./program-management.css";

export type ProgramStatistic = {label:string;value:number|null;hint?:string};
export function ProgramManagementHeader({program,description,directory,statistics,href,statisticsSlot}:{program:"TUPAD"|"SPES";description:string;directory:string;statistics:readonly ProgramStatistic[];href:(directory:"Applicants"|"Beneficiaries")=>string;statisticsSlot?:ReactNode}) {
  const Icon=program==="SPES"?GraduationCap:HardHat;
  const icons=[ClipboardList,Users,CalendarDays,HelpCircle];
  return <header className="program-heading">
    <div className="program-heading-top"><div className="program-title"><span className="program-emblem"><Icon aria-hidden="true"/></span><div><h1 tabIndex={-1}>{program} Management</h1><p>{description}</p></div></div>
      <section className="program-statistics" aria-label={`${program} statistics`}>{statisticsSlot??statistics.map((stat,index)=>{const StatIcon=icons[index%icons.length];return <div className="program-statistic" key={stat.label}><span className="program-statistic-icon"><StatIcon aria-hidden="true"/></span><div><p>{stat.label}</p><strong>{stat.value==null?"—":stat.value.toLocaleString()}</strong><small>{stat.value==null?"Unavailable":stat.hint??"All program years"}</small></div></div>;})}</section>
    </div>
    <nav className="program-tabs" aria-label={`${program} directory views`}>{(["Applicants","Beneficiaries"] as const).map(view=>{const TabIcon=view==="Applicants"?ClipboardList:Users;return <Link key={view} href={href(view)} aria-current={directory===view?"page":undefined}><TabIcon aria-hidden="true"/>{view}<NavigationPending/></Link>;})}</nav>
  </header>;
}
export function RecordIdentity({name,identifier,gender,age,children,metadata}:{name:string;identifier:string;gender?:string|null;age?:string|null;children:ReactNode;metadata?:ReactNode}) {
  const words=name.replace(/[,]/g," ").split(/\s+/).filter(Boolean);
  const initials=[words[0]?.[0],words.length>1?words.at(-1)?.[0]:""].join("").toLocaleUpperCase();
  const genderLabel=gender?/^f$/i.test(gender)?"Female":/^m$/i.test(gender)?"Male":gender:null;
  const hasAge=age&&!/^(n\/?a|not (?:recorded|provided)|unknown|—|-)$/i.test(age.trim());
  return <div className="program-identity"><span className="program-avatar" aria-hidden="true">{initials||"—"}</span><div className="program-identity-copy"><div className="program-name-line"><div className="program-name">{children}</div><span className="program-demographics">{genderLabel&&<span className="program-gender" data-gender={/^(female|f)$/i.test(genderLabel)?"female":/^(male|m)$/i.test(genderLabel)?"male":"other"}>{genderLabel}</span>}{hasAge&&<span className="program-age">Age {age}</span>}</span></div><p className="program-record-id"><Hash aria-hidden="true"/><span title={identifier}>{identifier}</span></p>{metadata&&<div className="program-row-metadata">{metadata}</div>}</div></div>;
}
export function UnrecordedApplicationDate(){return <span className="program-date"><CalendarDays aria-hidden="true"/><span>Not recorded<small>Application date</small></span></span>;}

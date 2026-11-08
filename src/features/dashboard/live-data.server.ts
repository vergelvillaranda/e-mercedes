import "server-only";
import type { AuthorizationContext } from "@/lib/auth/types";
import { canPerformProgramOperation } from "@/lib/auth/policy";
import { loadTupadCounts } from "@/features/tupad/management/live-records.server";
import { summarizeTupadCounts } from "@/features/tupad/management/live-summary";
import { getDashboardSnapshot } from "./data.server";
import { isTupadOnlyRelease,isSpesStagingEnabled } from "@/config/release";
import { loadSpesCounts } from "@/features/spes/persistence/insights.server";
import type { Statistic } from "./model";

export async function getProductionDashboardSnapshot(context:AuthorizationContext,mode:unknown,period:undefined,analyticsPeriod:unknown,readCounts:()=>Promise<Parameters<typeof summarizeTupadCounts>[0]>=loadTupadCounts) {
  const snapshot=getDashboardSnapshot(context,isTupadOnlyRelease()?"overview":mode,period,isTupadOnlyRelease()?"all":analyticsPeriod);
  // Synthetic analytics remain available for other modules, never for TUPAD.
  snapshot.analytics={...snapshot.analytics,programs:snapshot.analytics.programs.filter(program=>program.program!=="TUPAD")};
  if(snapshot.categories.state==="available")snapshot.categories={...snapshot.categories,value:snapshot.categories.value.filter(category=>category.program!=="TUPAD")};
  if(snapshot.activity.state==="available")snapshot.activity={...snapshot.activity,value:snapshot.activity.value.filter(item=>!item.id.endsWith("TUPAD"))};
  if(isTupadOnlyRelease()) {
    snapshot.core=[];snapshot.special=[];
    snapshot.analytics={...snapshot.analytics,programs:[],periods:[]};
    const unavailable={state:"unavailable" as const,reason:"Unavailable in the TUPAD-only release; no verified source is connected."};
    snapshot.trends=unavailable;snapshot.categories=unavailable;snapshot.activity=unavailable;snapshot.calendar=unavailable;
    snapshot.lmi={allowed:false,state:"unavailable"};
  }
  const [spesResult,tupadResult]=await Promise.allSettled([isSpesStagingEnabled()&&canPerformProgramOperation(context,"SPES","spes.view")?loadSpesCounts():Promise.resolve([]),canPerformProgramOperation(context,"TUPAD","tupad.view")?readCounts():Promise.resolve([])]);
  if(isSpesStagingEnabled()&&canPerformProgramOperation(context,"SPES","spes.view")){
    try{if(spesResult.status==="rejected")throw spesResult.reason;const rows=spesResult.value;snapshot.core=[...snapshot.core,...(["Applicants","Beneficiaries"] as const).map(directory=>({key:`spes-${directory.toLowerCase()}`,label:`SPES ${directory} records · All source years`,unit:"count" as const,data:{state:"available" as const,source:"verified" as const,value:rows.filter(r=>r.directory===directory).reduce((n,r)=>n+r.count,0)}}))];}
    catch{snapshot.core=[...snapshot.core,{key:"spes",label:"SPES records",unit:"count",data:{state:"unavailable",reason:"SPES database unavailable. No sample counts substituted."}}];}
  }
  if(!canPerformProgramOperation(context,"TUPAD","tupad.view"))return snapshot;
  let tupad:Statistic[];
  try {
    if(tupadResult.status==="rejected")throw tupadResult.reason;
    const counts=summarizeTupadCounts(tupadResult.value);
    tupad=(["Beneficiaries","Applicants"] as const).map(category=>({key:`tupad-${category.toLowerCase()}`,label:`TUPAD ${category} · All program years`,unit:"count",data:{state:"available",source:"verified",value:counts[category==="Beneficiaries"?"beneficiaries":"applicants"]}}));
  }catch{tupad=[{key:"tupad",label:"TUPAD records",unit:"count",data:{state:"unavailable",reason:"The TUPAD database could not be reached. No sample counts are substituted."}}];}
  snapshot.core=[...snapshot.core.filter(statistic=>statistic.key!=="tupad"),...tupad];
  return snapshot;
}

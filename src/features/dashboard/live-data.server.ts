import "server-only";
import type { AuthorizationContext } from "@/lib/auth/types";
import { canPerformProgramOperation } from "@/lib/auth/policy";
import { loadTupadCounts } from "@/features/tupad/management/live-records.server";
import { summarizeTupadCounts } from "@/features/tupad/management/live-summary";
import { getDashboardSnapshot } from "./data.server";
import type { Statistic } from "./model";

export async function getProductionDashboardSnapshot(context:AuthorizationContext,mode:unknown,period:undefined,analyticsPeriod:unknown,readCounts=loadTupadCounts) {
  const snapshot=getDashboardSnapshot(context,mode,period,analyticsPeriod);
  // Synthetic analytics remain available for other modules, never for TUPAD.
  snapshot.analytics={...snapshot.analytics,programs:snapshot.analytics.programs.filter(program=>program.program!=="TUPAD")};
  if(snapshot.categories.state==="available")snapshot.categories={...snapshot.categories,value:snapshot.categories.value.filter(category=>category.program!=="TUPAD")};
  if(snapshot.activity.state==="available")snapshot.activity={...snapshot.activity,value:snapshot.activity.value.filter(item=>!item.id.endsWith("TUPAD"))};
  if(!canPerformProgramOperation(context,"TUPAD","tupad.view"))return snapshot;
  let tupad:Statistic[];
  try {
    const counts=summarizeTupadCounts(await readCounts());
    tupad=(["Beneficiaries","Applicants"] as const).map(category=>({key:`tupad-${category.toLowerCase()}`,label:`TUPAD ${category} · All program years`,unit:"count",data:{state:"available",source:"verified",value:counts[category==="Beneficiaries"?"beneficiaries":"applicants"]}}));
  }catch{tupad=[{key:"tupad",label:"TUPAD records",unit:"count",data:{state:"unavailable",reason:"The TUPAD database could not be reached. No sample counts are substituted."}}];}
  snapshot.core=[...snapshot.core.filter(statistic=>statistic.key!=="tupad"),...tupad];
  return snapshot;
}

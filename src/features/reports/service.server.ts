import "server-only";
import {ofwAccountEligible} from '@/features/ofw-registry/access';
import { assertPermission,assertProgramAccess,hasPermission,canPerformProgramOperation } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";
import { protectedRoutes } from "@/lib/auth/routes";
import { calendarDate,isReportingMonth } from "@/features/dashboard/dates";
import { REPORT_INPUT,REPORT_PROGRAMS,REPORT_RESPONSE,MAX_REPORT_ROWS,type ReportScope,type ReportPreview } from "./model";
import { SYNTHETIC_REPORT_PROVIDERS,type ReportProvider } from "./providers.server";
import { isTupadOnlyRelease,isSpesStagingEnabled } from "@/config/release";

export class ReportError extends Error{constructor(public readonly category:"invalid"|"unavailable"|"too_large"){super("REPORT_OPERATION_UNAVAILABLE");}}
export function getReportScope(context:AuthorizationContext):ReportScope{
  assertPermission(context,"reports.view");
  const generate=hasPermission(context,"reports.generate");
  return {programs:REPORT_PROGRAMS.filter(item=>(!isTupadOnlyRelease()||item.program==="OFW"&&ofwAccountEligible(context)||item.program==="TUPAD"||item.program==="SPES"&&isSpesStagingEnabled())&&canPerformProgramOperation(context,item.program,protectedRoutes[item.href].permission)),
    generate,export:generate&&hasPermission(context,"reports.export"),lmi:!isTupadOnlyRelease()};
}
/** The selected month refers ONLY to the explicit recorded field, not a KPI,
 * reporting convention, work calendar, benefit period or processing deadline. */
export function reportPeriodMatches(recorded:string|null,period:string){
  if(recorded===null)return period==="all";
  if(recorded.length===7){if(!isReportingMonth(recorded))throw new ReportError("unavailable");}
  else {try{calendarDate(recorded);}catch{throw new ReportError("unavailable");}}
  return period==="all"||recorded.slice(0,7)===period;
}
export function generateSyntheticReport(context:AuthorizationContext,input:unknown,exporting=false,
  providers:readonly ReportProvider[]=SYNTHETIC_REPORT_PROVIDERS,now=new Date()):ReportPreview{
  if(isTupadOnlyRelease())throw new ReportError("unavailable");
  assertPermission(context,"reports.view");assertPermission(context,"reports.generate");
  if(exporting)assertPermission(context,"reports.export");
  const parsed=REPORT_INPUT.safeParse(input);if(!parsed.success)throw new ReportError("invalid");
  const request=parsed.data;
  const base:ReportPreview={source:"synthetic",state:"unavailable",...request,programLabel:"",reportName:"Synthetic report preview",periodBasis:"Not configured",
    generatedBy:"Authenticated operator (name omitted in demonstration)",generatedAt:now.toISOString(),total:null,excludedUndated:null,counts:[],artaRows:[],reason:""};
  if(request.type==="lmi"||request.type==="custom"){
    if(request.program!==""||request.period!=="all"||request.status!=="all")throw new ReportError("invalid");
    return {...base,reportName:request.type==="lmi"?"LMI document":"Custom report",reason:request.type==="lmi"?"No approved LMI PDF or disclosure policy is configured.":"Custom report fields, layout and disclosure rules require owner approval."};
  }
  const definition=REPORT_PROGRAMS.find(item=>item.program===request.program);if(!definition)throw new ReportError("invalid");
  assertProgramAccess(context,definition.program,protectedRoutes[definition.href].permission);
  if(request.type==="arta-recorded"&&request.program!=="ARTA")throw new ReportError("invalid");
  if(request.status!=="all"&&!definition.statuses.some(status=>status===request.status))throw new ReportError("invalid");
  const metadata={...base,programLabel:definition.label,reportName:`${definition.label} · ${request.type==="arta-recorded"?"Recorded ARTA fields":"Status-count summary"}`,
    periodBasis:definition.periodBasis??"No approved report-date field"};
  if(request.period!=="all"&&!definition.periodBasis)return {...metadata,reason:"No structured, approved report-date field exists for this module. Choose all available demo records; no date is inferred from batch or schedule text."};
  const provider=providers.find(value=>value.program===definition.program);if(!provider)throw new ReportError("unavailable");
  const rows=provider.read(context);if(rows.length>MAX_REPORT_ROWS)throw new ReportError("too_large");
  if(rows.some(row=>!definition.statuses.some(status=>status===row.status)))throw new ReportError("unavailable");
  // Validate all supplied dates even when not selected; invalid source data is
  // unavailable, never a fabricated empty/zero report.
  const dated=rows.filter(row=>reportPeriodMatches(row.period,request.period));
  const filtered=dated.filter(row=>request.status==="all"||row.status===request.status);
  const counts=definition.statuses.filter(status=>request.status==="all"||status===request.status).map(status=>({status,count:filtered.filter(row=>row.status===status).length}));
  const artaRows=request.type==="arta-recorded"?filtered.map(row=>{if(!row.arta)throw new ReportError("unavailable");return {serviceTransaction:row.arta.serviceTransaction,
    targetProcessingDays:row.arta.targetProcessingDays,actualDays:row.arta.actualDays,reportingMonth:row.arta.reportingMonth,status:row.arta.status};}):[];
  const result={...metadata,state:filtered.length?"ready" as const:"empty" as const,total:filtered.length,
    excludedUndated:request.period==="all"?0:rows.filter(row=>row.period===null).length,counts,artaRows,reason:""};
  if(!REPORT_RESPONSE.safeParse(result).success)throw new ReportError("unavailable");return result;
}

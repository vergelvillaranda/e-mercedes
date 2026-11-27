import "server-only";
import {searchOfw,ofwSummary,ofwAccessScope} from '@/features/ofw-registry/service.server';
import {ofwAccountEligible} from '@/features/ofw-registry/access';
import {processingStatuses} from '@/features/ofw-registry/model';

import { applicationTable } from "@/db/namespace-sql";
import { activeTupadRecord } from "./active-record.server";
import { sql } from "drizzle-orm";
import { assertPermission, assertProgramAccess } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";
import { withTupadRead, loadTupadCounts } from "./live-records.server";
import type { SearchProvider } from "@/features/search/providers.server";
import { searchSyntheticRecords } from "@/features/search/service.server";
import { SEARCH_MODULES } from "@/features/search/model";
import { REPORT_INPUT, REPORT_RESPONSE, type ReportPreview } from "@/features/reports/model";
import { ReportError } from "@/features/reports/service.server";

import { summarizeTupadCounts } from "./live-summary";
import { isSpesStagingEnabled } from "@/config/release";
import { spesSearchProvider,loadSpesCounts } from "@/features/spes/persistence/insights.server";
import { summarizeSpes } from "@/features/spes/summary";
import { SPES_STATUSES } from "@/features/spes/demo-records";

const liveSearch:SearchProvider={module:SEARCH_MODULES.find(module=>module.program==="TUPAD")!,async search(context,query,{offset,limit}){
  assertPermission(context,"search.use");assertProgramAccess(context,"TUPAD","tupad.view");
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<0||limit>50)throw new Error("INVALID_SEARCH_WINDOW");
  const pattern=`%${query.replace(/[\\%_]/g,"\\$&")}%`;
  return withTupadRead(async tx=>{
    const where=sql`${activeTupadRecord()} AND (concat_ws(' ',p.first_name,p.middle_name,p.last_name,p.extension_name) ILIKE ${pattern}
      OR r.tupad_id ILIKE ${pattern} OR p.street ILIKE ${pattern} OR p.barangay ILIKE ${pattern}
      OR p.municipality ILIKE ${pattern} OR p.province ILIKE ${pattern} OR p.contact ILIKE ${pattern}
      OR p.sex ILIKE ${pattern} OR p.birthdate::text ILIKE ${pattern}
      OR b.label ILIKE ${pattern} OR b.official_batch_number ILIKE ${pattern} OR r.year::text ILIKE ${pattern}
      OR r.category ILIKE ${pattern} OR r.participation_kind ILIKE ${pattern}
      OR r.days_worked::text ILIKE ${pattern} OR r.daily_wage::text ILIKE ${pattern} OR r.total_amount::text ILIKE ${pattern}
      OR r.source_file ILIKE ${pattern} OR r.source_sheet ILIKE ${pattern}
      OR r.application_decision ILIKE ${pattern} OR r.workflow_status::text ILIKE ${pattern})`;
    const [count]=await tx.execute<{total:number}>(sql`SELECT count(*)::int AS total FROM ${applicationTable("tupad_records")} r JOIN ${applicationTable("tupad_people")} p ON p.id=r.person_id JOIN ${applicationTable("tupad_batches")} b ON b.id=r.batch_id AND b.year=r.year WHERE ${where}`);
    const hits=await tx.execute<{key:string;title:string;summary:string;status:string}>(sql`SELECT r.id::text AS key,concat_ws(' ',p.first_name,p.middle_name,p.last_name,p.extension_name) AS title,
      left(concat_ws(' · ',p.barangay,p.municipality,b.label),240) AS summary,COALESCE(r.application_decision,r.workflow_status::text,'No recorded status') AS status
      FROM ${applicationTable("tupad_records")} r JOIN ${applicationTable("tupad_people")} p ON p.id=r.person_id JOIN ${applicationTable("tupad_batches")} b ON b.id=r.batch_id AND b.year=r.year
      WHERE ${where} ORDER BY p.last_name,p.first_name,r.id LIMIT ${limit} OFFSET ${offset}`);
    return {total:count.total,hits:Array.from(hits)};
  });
}};

export async function searchProductionRecords(context:AuthorizationContext,input:unknown) {
  const allowedOfw=ofwAccountEligible(context)&&Boolean(await ofwAccessScope(context));
  const scoped=allowedOfw?context:{...context,permissions:context.permissions.filter(p=>!p.startsWith('ofw.'))};
  return searchSyntheticRecords(scoped,input,[...(allowedOfw?[{module:SEARCH_MODULES.find(m=>m.program==='OFW')!,search:searchOfw}]:[]),liveSearch,...(isSpesStagingEnabled()?[spesSearchProvider]:[])],"verified");
}

export async function generateProductionReport(context:AuthorizationContext,input:unknown,exporting=false,readCounts:()=>Promise<Parameters<typeof summarizeTupadCounts>[0]>=loadTupadCounts):Promise<ReportPreview> {
  const parsed=REPORT_INPUT.safeParse(input);if(!parsed.success)throw new ReportError("invalid");
  if(parsed.data.program==='OFW'){
    assertPermission(context,'reports.view');assertPermission(context,'reports.generate');if(exporting)assertPermission(context,'reports.export');
    const request=parsed.data;if(request.type!=='program-summary'||request.status!=='all'&&![...processingStatuses,'Not recorded'].includes(request.status))throw new ReportError('invalid');
    const summary=await ofwSummary(context,request.status);
    const base={...request,source:'verified' as const,programLabel:'OFW Assistance',reportName:'OFW · Recorded processing-status counts',periodBasis:'Historical registry has no approved monthly processing date',generatedBy:'Authenticated operator' as const,generatedAt:new Date().toISOString(),artaRows:[],excludedUndated:0,reason:''};
    if(request.period!=='all')return REPORT_RESPONSE.parse({...base,state:'unavailable',total:null,counts:[],reason:'Choose all records. No application date or processing stage is inferred from historical OFW classification.'});
    return REPORT_RESPONSE.parse({...base,...summary,state:summary.total?'ready':'empty'});
  }
  if(parsed.data.program==="SPES"&&isSpesStagingEnabled()){
    assertPermission(context,"reports.view");assertPermission(context,"reports.generate");if(exporting)assertPermission(context,"reports.export");assertProgramAccess(context,"SPES","spes.view");
    const request=parsed.data;if(request.type!=="program-summary"||request.status!=="all"&&![...SPES_STATUSES,"Not recorded"].includes(request.status))throw new ReportError("invalid");
    const base:ReportPreview={...request,source:"verified",state:"unavailable",programLabel:"SPES",reportName:"SPES Summary",periodBasis:"Source program years; directory and recorded status are separate",generatedBy:"Authenticated operator",generatedAt:new Date().toISOString(),total:null,excludedUndated:null,counts:[],artaRows:[],reason:""};
    if(request.period!=="all")return {...base,reason:"SPES source records contain years, not approved monthly application dates. Choose all program years."};
    const summary=summarizeSpes(await loadSpesCounts(),request.status);return REPORT_RESPONSE.parse({...base,...summary,state:summary.total?"ready":"empty",excludedUndated:0});
  }
  if(parsed.data.program!=="TUPAD"){
    throw new ReportError("invalid");
  }
  assertPermission(context,"reports.view");assertPermission(context,"reports.generate");if(exporting)assertPermission(context,"reports.export");
  assertProgramAccess(context,"TUPAD","tupad.view");
  const request=parsed.data;if(request.type!=="program-summary")throw new ReportError("invalid");
  const statuses=["Pending","Approved","Released","Completed","Pending Review","Not Approved","No recorded status"];
  if(request.status!=="all"&&!statuses.includes(request.status))throw new ReportError("invalid");
  const base:ReportPreview={...request,source:"verified",state:"unavailable",programLabel:"TUPAD",reportName:"TUPAD · Decision / workflow summary",periodBasis:"All program years; application decision takes precedence over workflow status",generatedBy:"Authenticated operator",generatedAt:new Date().toISOString(),total:null,excludedUndated:null,counts:[],artaRows:[],reason:""};
  if(request.period!=="all")return {...base,reason:"TUPAD records have program years, not approved monthly application dates. Choose all periods."};
  const {counts,total}=summarizeTupadCounts(await readCounts(),request.status);
  return REPORT_RESPONSE.parse({...base,state:total?"ready":"empty",total,excludedUndated:0,counts});
}

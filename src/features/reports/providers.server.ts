import "server-only";
import type { ProgramKey } from "@/db/catalog";
import type { AuthorizationContext } from "@/lib/auth/types";
import { assertPermission,assertProgramAccess } from "@/lib/auth/policy";
import { protectedRoutes } from "@/lib/auth/routes";
import { TUPAD_DEMO_RECORDS } from "@/features/tupad/demo-data.server";
import { SPES_DEMO_RECORDS } from "@/features/spes/demo-data.server";
import { LIVELIHOOD_DEMO_RECORDS } from "@/features/livelihood/demo-data.server";
import { OFW_DEMO_RECORDS } from "@/features/ofw/demo-data.server";
import { TESDA_DEMO_RECORDS } from "@/features/tesda/demo-data.server";
import { JOB_SEEKERS_DEMO_RECORDS } from "@/features/job-seekers/demo-data.server";
import { JOB_REFERRALS_DEMO_RECORDS } from "@/features/job-referrals/demo-data.server";
import { CDSP_DEMO_RECORDS } from "@/features/cdsp/demo-data.server";
import { GIP_DEMO_RECORDS } from "@/features/gip/demo-data.server";
import { ARTA_DEMO_RECORDS } from "@/features/arta/demo-data.server";
import { REPORT_PROGRAMS,type ReportPreview } from "./model";

export type ReportRecord={status:string;period:string|null;arta?:ReportPreview["artaRows"][number]};
export type ReportProvider={program:ProgramKey;read:(context:AuthorizationContext)=>readonly ReportRecord[]};
function adapter<T extends {demonstration:true}>(program:ProgramKey,records:readonly T[],project:(record:T)=>ReportRecord):ReportProvider{
  return {program,read(context){
    assertPermission(context,"reports.view");assertPermission(context,"reports.generate");
    const definition=REPORT_PROGRAMS.find(item=>item.program===program)!;
    assertProgramAccess(context,program,protectedRoutes[definition.href].permission);
    return records.map(record=>{if(record.demonstration!==true)throw new Error("SYNTHETIC_REPORT_REQUIRED");return project(record);});
  }};
}
/** Purpose-specific minimized projection, not a generic records export. No
 * names/contact/IDs/provenance/money enter the report service or browser DTO. */
export const SYNTHETIC_REPORT_PROVIDERS:readonly ReportProvider[]=[
  adapter("TUPAD",TUPAD_DEMO_RECORDS,r=>({status:r.status,period:null})),
  adapter("SPES",SPES_DEMO_RECORDS,r=>({status:r.applicationStatus,period:null})),
  adapter("LIVELIHOOD",LIVELIHOOD_DEMO_RECORDS,r=>({status:r.status,period:r.dateFiled})),
  adapter("OFW",OFW_DEMO_RECORDS,r=>({status:r.status,period:null})),
  adapter("TESDA",TESDA_DEMO_RECORDS,r=>({status:r.status,period:null})),
  adapter("JOB_SEEKERS",JOB_SEEKERS_DEMO_RECORDS,r=>({status:r.status,period:r.dateRegistered})),
  adapter("JOB_REFERRALS",JOB_REFERRALS_DEMO_RECORDS,r=>({status:r.status,period:r.dateIssued})),
  adapter("CDSP",CDSP_DEMO_RECORDS,r=>({status:r.status,period:r.activityDate})),
  adapter("GIP",GIP_DEMO_RECORDS,r=>({status:r.status,period:r.startDate})),
  adapter("ARTA",ARTA_DEMO_RECORDS,r=>({status:r.status,period:r.reportingMonth,arta:{serviceTransaction:r.serviceTransaction,
    targetProcessingDays:r.targetProcessingDays,actualDays:r.actualDays,reportingMonth:r.reportingMonth,status:r.status}})),
];

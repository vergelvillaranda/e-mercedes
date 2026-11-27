import { z } from "zod";
import { SEARCH_MODULES } from "@/features/search/model";
import { isReportingMonth } from "@/features/dashboard/dates";
import { TUPAD_STATUSES } from "@/features/tupad/demo-records";
import { SPES_STATUSES } from "@/features/spes/demo-records";
import { LIVELIHOOD_STATUSES } from "@/features/livelihood/demo-records";
import { OFW_STATUSES } from "@/features/ofw/demo-records";
import { TESDA_STATUSES } from "@/features/tesda/demo-records";
import { JOB_SEEKERS_STATUSES } from "@/features/job-seekers/demo-records";
import { JOB_REFERRALS_STATUSES } from "@/features/job-referrals/demo-records";
import { CDSP_STATUSES } from "@/features/cdsp/demo-records";
import { GIP_STATUSES } from "@/features/gip/demo-records";
import { ARTA_STATUSES } from "@/features/arta/demo-records";

const statuses = { TUPAD:[...TUPAD_STATUSES,"Pending Review","Not Approved","No recorded status"], SPES:[...SPES_STATUSES,"Not recorded"], LIVELIHOOD:LIVELIHOOD_STATUSES, OFW:[...OFW_STATUSES,"Not recorded"], TESDA:TESDA_STATUSES,
  JOB_SEEKERS:JOB_SEEKERS_STATUSES, JOB_REFERRALS:JOB_REFERRALS_STATUSES, CDSP:CDSP_STATUSES, GIP:GIP_STATUSES, ARTA:ARTA_STATUSES };
const periods = { TUPAD:null,SPES:null,LIVELIHOOD:"Date Filed",OFW:null,TESDA:null,JOB_SEEKERS:"Date Registered",JOB_REFERRALS:"Date Issued",CDSP:"Date",GIP:"Start Date",ARTA:"Reporting Month" };
export const REPORT_PROGRAMS = SEARCH_MODULES.map(item=>({...item,statuses:statuses[item.program],periodBasis:periods[item.program]}));
export type ReportProgram = typeof REPORT_PROGRAMS[number];
export const REPORT_INPUT = z.strictObject({
  type:z.enum(["program-summary","arta-recorded","lmi","custom"]),
  program:z.enum(["",...REPORT_PROGRAMS.map(item=>item.program)]), period:z.string().refine(value=>value==="all"||isReportingMonth(value)),
  status:z.string().max(40).refine(value=>!/[\u0000-\u001f\u007f]/.test(value)),
});
export type ReportInput=z.infer<typeof REPORT_INPUT>;
export const MAX_REPORT_ROWS=200,MAX_REPORT_BYTES=256*1024;
const text=(max:number)=>z.string().max(max).refine(value=>!/[\u0000-\u001f\u007f]/.test(value));
const optionalDays=z.string().regex(/^(?:0|[1-9][0-9]{0,9})$/).nullable();
export const REPORT_RESPONSE=z.strictObject({
  source:z.enum(["synthetic","verified"]),state:z.enum(["ready","empty","unavailable"]),type:REPORT_INPUT.shape.type,
  program:REPORT_INPUT.shape.program,programLabel:text(40),reportName:text(120),period:REPORT_INPUT.shape.period,status:text(40),
  periodBasis:text(100),generatedBy:z.enum(["Authenticated operator (name omitted in demonstration)","Authenticated operator"]),generatedAt:z.iso.datetime(),
  total:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),excludedUndated:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
  counts:z.array(z.strictObject({status:text(40),count:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)})).max(10),
  artaRows:z.array(z.strictObject({serviceTransaction:text(240),targetProcessingDays:optionalDays,actualDays:optionalDays,
    reportingMonth:z.string().refine(isReportingMonth).nullable(),status:z.enum(ARTA_STATUSES)})).max(MAX_REPORT_ROWS),
  reason:text(400),
}).refine(value=>value.source!=="synthetic"||(value.total??0)<=MAX_REPORT_ROWS).refine(value=>value.state==="unavailable"?value.total===null&&value.counts.length===0&&value.artaRows.length===0:
  value.total!==null&&value.counts.reduce((sum,row)=>sum+row.count,0)===value.total&&value.artaRows.length<=(value.total??0));
export type ReportPreview=z.infer<typeof REPORT_RESPONSE>;
export type ReportScope={programs:readonly ReportProgram[];generate:boolean;export:boolean;lmi:boolean};

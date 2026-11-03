import type { RecordDetailSection } from "@/components/records/record-detail-dialog";
import { managedName, TUPAD_SOURCE_BATCHES, type ManagedRecord } from "./model";

/** Already-authorized temporary records only. No inferred identity or payment. */
export function temporarySummary(records: readonly ManagedRecord[]) {
  return { records: records.length, batches: new Set(records.map(row=>row.batchId)).size,
    years: new Set(records.map(row=>row.year)).size, review: records.filter(row=>row.duplicateWarning).length };
}
export function batchLabel(record: Pick<ManagedRecord,"batchId"> & {batchLabel?:string}) {
  return record.batchLabel ?? TUPAD_SOURCE_BATCHES.find(batch=>batch.id===record.batchId)?.label ?? "Not provided";
}
export function managedDetailSections(record: ManagedRecord): RecordDetailSection[] {
  const values=record.values;
  const fields=(names:readonly [string,string][])=>names.map(([key,label])=>({label,value:values[key]}));
  const applicant=record.category==="Applicants";
  return [
    {title:"Personal Information",fields:[{label:"Full name",value:managedName(values)},...fields([["tupadId","TUPAD ID"],["sex","Sex"],["birthdate","Birthdate"],["contact","Contact number"]]),...(values.dependent!==undefined?[{label:"Dependent (source value)",value:values.dependent}]:[])]},
    {title:"Address",fields:fields([["street","Street"],["barangay","Barangay"],["municipality","Municipality"],["province","Province"]])},
    {title:applicant?"Application Information":"TUPAD Participation",fields:[{label:"Original record classification",value:record.category},{label:"Application decision",value:record.applicationDecision},{label:"Workflow status",value:record.workflowStatus},{label:"Applicant registration state",value:record.registrationState}]},
    ...(record.decisionHistory?.length?[{title:"Application Decision History",fields:record.decisionHistory.map(event=>({label:`Version ${event.version} · ${event.from} → ${event.to}`,value:`${event.at} · ${event.actor}${event.reason?" · "+event.reason:""}`}))}]:[]),
    {title:"Batch Information",fields:[{label:"Program year",value:record.year},{label:"Administrative batch / group",value:batchLabel(record)},{label:"Official batch number",value:record.officialBatchNumber}]},
    {title:applicant?"Participation Details":"Work and Payment Details",fields:[{label:"Participation",value:record.participationKind},...fields([["daysWorked","Days worked"],["dailyWage","Daily wage (PHP)"],["totalAmount","Total amount (PHP)"]]),{label:"Payment status",value:record.paymentStatus}]},
    {title:"Source Provenance",fields:[{label:"Source file",value:record.sourceFile},{label:"Source sheet",value:record.sourceSheet},{label:"Source Excel row",value:record.sourceRow}]},
    {title:applicant?"Notes and Review Flags":"Review Warnings",fields:[{label:"Duplicate candidate",value:record.validationIssues!==undefined?(record.validationIssues.join("; ")||"No recorded review issues"):record.duplicateWarning?"Possible duplicate / repeat participation reviewed. Separate record retained; no merge.":"No recorded review flag"}]},
  ];
}

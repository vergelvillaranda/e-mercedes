import { applicationDecisionSchema, nextApplicationDecision, participantCreateSchema, possibleManagedDuplicate, validSourceBatch, type ManagedRecord } from "./model";
export type ManagedCapabilities={view:boolean;create:boolean;update?:boolean;writable?:boolean;decide?:boolean;reopen?:boolean;archive?:boolean;restore?:boolean;approvedTrash?:boolean;approvalVisible?:boolean;approve?:boolean;export?:boolean};
/** Atomic pure synthetic adapter. No browser role flags are accepted by the
 * independent server service. Actor is an explicit fictional UI attribution. */
export function registerTemporary(records:readonly ManagedRecord[],input:unknown,capabilities:ManagedCapabilities):ManagedRecord[]{
  if(!capabilities.view||!capabilities.create)throw new Error("denied");
  const parsed=participantCreateSchema.safeParse(input);if(!parsed.success||!validSourceBatch(parsed.data.batchId,parsed.data.year))throw new Error("validation");
  const data=parsed.data;
  if(records.some(row=>row.submissionId===data.submissionId))throw new Error("conflict");
  const duplicate=records.some(row=>possibleManagedDuplicate(row.values,data.values));
  if(duplicate&&!data.duplicateReview)throw new Error("review_required");
  return [...records,{...data,id:crypto.randomUUID(),personId:crypto.randomUUID(),workflowStatus:"Pending",paymentStatus:null,registrationState:null,participationKind:"MANUAL_ENTRY",version:1,duplicateWarning:duplicate,applicationDecision:"Pending Review",decisionHistory:[]}];
}
export function decideTemporary(records:readonly ManagedRecord[],input:unknown,capabilities:ManagedCapabilities):ManagedRecord[]{
  const parsed=applicationDecisionSchema.safeParse(input);if(!parsed.success)throw new Error("validation");
  const data=parsed.data;
  if(!capabilities.view||!(data.action==="reopen"?capabilities.reopen:capabilities.decide))throw new Error("denied");
  if(records.some(row=>row.decisionHistory?.some(event=>event.requestId===data.requestId)))throw new Error("conflict");
  const record=records.find(row=>row.id===data.id),next=nextApplicationDecision(record?.applicationDecision,data.action);
  if(!record||record.participationKind!=="MANUAL_ENTRY"||record.category!=="Applicants"||record.version!==data.expectedVersion||!next)throw new Error("conflict");
  return records.map(row=>row.id!==record.id?row:{...row,applicationDecision:next,version:row.version+1,decisionHistory:[...row.decisionHistory??[],{requestId:data.requestId,from:record.applicationDecision!,to:next,reason:data.reason,actor:"Fictional authorized operator (temporary)",at:new Date().toISOString(),version:row.version+1}]});
}

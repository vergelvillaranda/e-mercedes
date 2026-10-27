import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { ImportWorkbook, ImportedTupadRecord } from "../import/model";
import { APPROVED_WORKBOOKS } from "../import/model";
import { preparePrivateTupadMigration, type PrivateTupadPlan } from "./private-migration";

export class PrivateImportError extends Error {
  constructor(public readonly code:"authorization"|"validation"|"source"|"review"|"conflict"|"target"|"migrations"|"privileges"|"reconciliation"|"hosted_closed"|"unavailable") {
    super("PRIVATE_TUPAD_IMPORT_REFUSED");
  }
}
export const privateDigest=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const privateSourceKey=(row:Pick<ImportedTupadRecord,"sourceFile"|"sourceSheet"|"sourceRow">)=>JSON.stringify([row.sourceFile,row.sourceSheet,row.sourceRow]);
export const privateIssueDigest=(row:ImportedTupadRecord)=>privateDigest(row.issues);
export type PrivateSourceInput={file:string;fingerprint:string;workbook:ImportWorkbook};
// An in-process seal prevents callers mutating/constructing a plan after parsing.
// Source hashes must be independently approved; an actual-source execution stays closed.
const seals=new WeakMap<PrivateTupadPlan,string>();
export function preparePrivateImport(inputs:PrivateSourceInput[],sourceKind:PrivateTupadPlan["sourceKind"],approvedArtifacts:Readonly<Record<string,string>>) {
  try {
    if(Object.keys(approvedArtifacts).length!==3||inputs.some(input=>input.fingerprint!==approvedArtifacts[input.file]))throw new Error();
    const plan=preparePrivateTupadMigration(inputs,sourceKind);
    seals.set(plan,privateDigest(plan));return plan;
  }catch{throw new PrivateImportError("source");}
}
export function assertPrivatePlan(plan:PrivateTupadPlan) {
  if(plan.sourceKind==="operator-original")throw new PrivateImportError("hosted_closed");
  if(!seals.has(plan)||seals.get(plan)!==privateDigest(plan))throw new PrivateImportError("source");
}
export const privateReviewSchema=z.object({
  requestId:z.uuid(),sourceFile:z.enum(APPROVED_WORKBOOKS),sourceSheet:z.string().min(1).max(240),sourceRow:z.number().int().positive(),
  expectedRevision:z.number().int().nonnegative(),disposition:z.enum(["approve","defer"]),
  reason:z.string().trim().min(3).max(1000).refine(value=>!/[\u0000-\u001f\u007f]/.test(value)),
}).strict();
export type PrivateReviewInput=z.infer<typeof privateReviewSchema>;
export type PrivateReview={request_id:string;source_file:string;source_sheet:string;source_row:number;source_artifact_sha256:string;issue_digest:string;revision:number;disposition:"approve"|"defer"};
export function selectPrivateImport(plan:PrivateTupadPlan,reviews:readonly PrivateReview[]) {
  assertPrivatePlan(plan);
  const byKey=new Map<string,PrivateReview>();
  for(const review of reviews){
    const key=privateSourceKey({sourceFile:review.source_file,sourceSheet:review.source_sheet,sourceRow:review.source_row});
    const row=plan.rows.find(row=>privateSourceKey(row)===key);
    if(!row||row.validation!=="warning"||review.source_artifact_sha256!==plan.artifacts[row.sourceFile]||review.issue_digest!==privateIssueDigest(row)||!["approve","defer"].includes(review.disposition))throw new PrivateImportError("review");
    const previous=byKey.get(key);if(previous?.revision===review.revision)throw new PrivateImportError("review");
    if(!previous||previous.revision<review.revision)byKey.set(key,review);
  }
  const selection=plan.rows.map(row=>{
    const review=byKey.get(privateSourceKey(row));
    if(row.validation==="warning"&&!review)throw new PrivateImportError("review");
    return {row,review,disposition:review?.disposition==="defer"?"deferred" as const:"imported" as const};
  });
  const imported=selection.filter(item=>item.disposition==="imported").length,deferred=selection.length-imported;
  if(imported+deferred!==plan.rows.length||(plan.sourceKind==="operator-original"&&selection.length!==4483))throw new PrivateImportError("reconciliation");
  return {selection,imported,deferred,digest:privateDigest(selection.map(item=>[privateSourceKey(item.row),item.disposition,item.review?.request_id??null]))};
}

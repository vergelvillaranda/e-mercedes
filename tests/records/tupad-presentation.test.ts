import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { batchLabel, managedDetailSections, temporarySummary } from "../../src/features/tupad/management/presentation";
import { managedPersonalFields, TUPAD_SOURCE_BATCHES, type ManagedRecord } from "../../src/features/tupad/management/model";

function record(overrides: Partial<ManagedRecord>={}): ManagedRecord {
  return {id:randomUUID(),personId:randomUUID(),submissionId:randomUUID(),category:"Beneficiaries",year:2026,batchId:TUPAD_SOURCE_BATCHES[0].id,
    values:{...Object.fromEntries(managedPersonalFields.map(field=>[field.name,""])),firstName:"Fictional",lastName:"Presentation",tupadId:"SYNTHETIC"},
    duplicateReview:false,duplicateWarning:false,participationKind:"MANUAL_ENTRY",workflowStatus:"Pending",paymentStatus:null,registrationState:null,version:1,...overrides};
}
test("temporary summary reports only supplied workspace records, not source workbook counts",()=>{
  assert.deepEqual(temporarySummary([]),{records:0,batches:0,years:0,review:0});
  assert.deepEqual(temporarySummary([record(),record({batchId:TUPAD_SOURCE_BATCHES[2].id,year:2024,duplicateWarning:true})]),{records:2,batches:2,years:2,review:1});
});
test("detail sections preserve missing values and exact decimals without payment inference",()=>{
  const row=record();row.values.daysWorked="0";row.values.totalAmount="0.01";
  const fields=managedDetailSections(row).flatMap(section=>section.fields);
  assert.equal(fields.find(field=>field.label==="Days worked")?.value,"0");
  assert.equal(fields.find(field=>field.label==="Total amount (PHP)")?.value,"0.01");
  for(const label of ["Payment status","Applicant registration state","Official batch number","Source file","Source sheet","Source Excel row"])assert.equal(fields.find(field=>field.label===label)?.value,null);
  assert.equal(fields.find(field=>field.label==="Daily wage (PHP)")?.value,"");
});
test("applicant detail keeps manual participation separate from Didn't Work and payment",()=>{
  const sections=managedDetailSections(record({category:"Applicants"}));
  assert.ok(sections.some(section=>section.title==="Application Information"));
  assert.ok(sections.some(section=>section.title==="Notes and Review Flags"));
  assert.equal(sections.flatMap(section=>section.fields).find(field=>field.label==="Participation")?.value,"Manual entry");
  assert.doesNotMatch(JSON.stringify(sections),/Didn't Work|Rejected|Blacklisted|Disqualified/);
});
test("administrative labels are not official numbers and unknown batches stay unavailable",()=>{
  for(const batch of TUPAD_SOURCE_BATCHES)assert.equal(batchLabel(record({batchId:batch.id})),batch.label);
  assert.equal(batchLabel(record({batchId:randomUUID()})),"Not provided");
});
test("duplicate warning describes review without merging or confirming identity",()=>{
  const sections=managedDetailSections(record({duplicateWarning:true}));
  assert.match(String(sections.at(-1)?.fields[0].value),/Separate record retained; no merge/);
});

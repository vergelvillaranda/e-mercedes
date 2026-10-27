import test from "node:test";
import assert from "node:assert/strict";
import { validFormFlow, fieldStep } from "../../src/lib/records/form-flow";
import { TUPAD_CREATE_FIELDS, TUPAD_CREATE_FORM_SCHEMA, TUPAD_CREATE_STEPS, tupadCreateDefaults, tupadCreateReview } from "../../src/features/tupad/management/create-form-model";
import { managedPersonalFields, managedValuesSchema, TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";

test("four-step flow covers every established field once and keeps review read-only",()=>{
  const names=TUPAD_CREATE_FIELDS.map(field=>field.name);
  assert.ok(validFormFlow(names,TUPAD_CREATE_STEPS));assert.equal(names.length,17);
  assert.deepEqual(new Set(names),new Set([...managedPersonalFields.map(field=>field.name),"year","batchId"]));
  assert.equal(fieldStep(TUPAD_CREATE_STEPS,"firstName"),0);assert.equal(fieldStep(TUPAD_CREATE_STEPS,"contact"),1);assert.equal(fieldStep(TUPAD_CREATE_STEPS,"tupadId"),2);
  assert.equal(validFormFlow(names.slice(1),TUPAD_CREATE_STEPS),false);
  assert.equal(validFormFlow(names,[...TUPAD_CREATE_STEPS.slice(0,3),{...TUPAD_CREATE_STEPS[3],fields:["firstName"]}]),false);
});
test("wizard retains provisional requiredness and optional values without adding policy fields",()=>{
  const values={...tupadCreateDefaults(),firstName:"Fictional",lastName:"Person",tupadId:"SYNTHETIC"};
  assert.ok(TUPAD_CREATE_FORM_SCHEMA.safeParse(values).success);
  for(const key of ["firstName","lastName","tupadId"])assert.equal(TUPAD_CREATE_FORM_SCHEMA.safeParse({...values,[key]:""}).success,false);
  for(const value of [{daysWorked:"1.5"},{dailyWage:"-1"},{totalAmount:"1.234"},{birthdate:"2025-02-29"},{sourceFile:"forged"},{actorId:"forged"}])assert.equal(TUPAD_CREATE_FORM_SCHEMA.safeParse({...values,...value}).success,false);
  const {year:_,batchId:__,...personal}=values;void _;void __;assert.ok(managedValuesSchema.safeParse(personal).success);
});
test("dependent batches retain exactly four approved groups and reject year mismatch",()=>{
  const field=TUPAD_CREATE_FIELDS.find(field=>field.name==="batchId")!;assert.equal(field.dependsOn,"year");
  assert.deepEqual(field.options?.map(option=>option.value),TUPAD_SOURCE_BATCHES.map(batch=>batch.id));
  for(const year of ["2024","2025","2026"])assert.equal(field.options?.filter(option=>option.parentValue===year).length,year==="2026"?2:1);
  const values={...tupadCreateDefaults(),firstName:"Fictional",lastName:"Person",tupadId:"SYNTHETIC"};
  assert.equal(TUPAD_CREATE_FORM_SCHEMA.safeParse({...values,year:"2024"}).success,false);
  assert.ok(TUPAD_CREATE_FORM_SCHEMA.safeParse({...values,year:"2024",batchId:TUPAD_SOURCE_BATCHES[2].id}).success);
});

test("review uses the established step order and field labels without changing input",()=>{
  const values={...tupadCreateDefaults(),firstName:"Fictional",dailyWage:"570.25",totalAmount:"0.01"};
  const original={...values},sections=tupadCreateReview(Object.freeze(values));
  assert.deepEqual(sections.map(({id,title,step})=>({id,title,step})),TUPAD_CREATE_STEPS.slice(0,-1).map(({id,title},step)=>({id,title,step})));
  assert.deepEqual(sections.flatMap(section=>section.fields.map(({name,label})=>({name,label}))),TUPAD_CREATE_FIELDS.map(({name,label})=>({name,label})));
  const fields=sections.flatMap(section=>section.fields);
  assert.equal(fields.find(field=>field.name==="batchId")?.value,TUPAD_SOURCE_BATCHES[0].label);
  for(const name of ["dailyWage","totalAmount","middleName","daysWorked"])assert.equal(fields.find(field=>field.name===name)?.value,values[name as keyof typeof values]);
  assert.deepEqual(values,original);
});

test("review displays missing batch safely rather than inventing a batch",()=>{
  const sections=tupadCreateReview({...tupadCreateDefaults(),batchId:""});
  assert.equal(sections.flatMap(section=>section.fields).find(field=>field.name==="batchId")?.value,"Not provided");
});

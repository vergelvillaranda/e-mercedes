import test from "node:test";
import assert from "node:assert/strict";
import {prepareSpesImport} from "../../scripts/spes-import";
import {summarizeSpes} from "../../src/features/spes/summary";
import {SPES_LIVE_FIELDS,SPES_LIVE_VALUES} from "../../src/features/spes/fields";

const cell=(value:string)=>({value,type:"s",formula:null,style:null});
type Book=Parameters<typeof prepareSpesImport>[0][number];
test("source rows stay separate, retain originals and directory does not invent deployment",()=>{
 const historical:Book={file:"history.xlsx",sha256:"a".repeat(64),sheets:[{name:"2024 (1)",rows:[{row:1,cells:{B:cell("Name")}},{row:2,cells:{A:cell("1"),B:cell("Fixture Student"),C:cell("Recorded barangay")}}]}]};
 const applicants:Book={file:"applicants.xlsx",sha256:"b".repeat(64),sheets:[{name:"Sheet1",rows:[{row:1,cells:{B:cell("Name"),I:cell("School")}},{row:2,cells:{A:cell("1"),B:cell("Student, Fixture"),F:cell("001234"),K:cell("Source text")}}, {row:3,cells:{B:cell("TOTAL SPES APPLICANTS:1")}}]}]};
 const result=prepareSpesImport([historical,applicants]);assert.equal(result.rows.length,2);assert.equal(result.footers.length,1);assert.equal(result.duplicates.length,1);
 assert.equal(result.rows[0].directory,"Beneficiaries");assert.equal(result.rows[0].applicationStatus,null);assert.equal(result.rows[0].school,null);assert.equal(result.rows[0].programYear,2024);
 assert.equal(result.rows[1].directory,"Applicants");assert.equal(result.rows[1].applicationStatus,"Applied");assert.equal(result.rows[1].contact,"001234");assert.equal(result.rows[1].parentsIncome,"Source text");assert.deepEqual(result.rows[1].sourceData,applicants.sheets[0].rows[1].cells);
 assert.equal(result.rows.every(r=>r.needsReview===true),true);
});
test("SPES summaries count source records and retain unknown statuses separately",()=>{
 assert.deepEqual(summarizeSpes([{directory:"Beneficiaries",status:null,count:327},{directory:"Applicants",status:"Applied",count:426}]),{total:753,counts:[{status:"Beneficiaries · Not recorded",count:327},{status:"Applicants · Applied",count:426}]});
});
test("manual forms preserve unknown optional information and reject forged provenance",()=>{
 const values={...Object.fromEntries(SPES_LIVE_FIELDS.map(f=>[f.name,""])),studentName:"Fixture student",directory:"Applicants"};
 assert.equal(SPES_LIVE_VALUES.safeParse(values).success,true);assert.equal(SPES_LIVE_VALUES.safeParse({...values,sourceFile:"forged.xlsx"}).success,false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { historicalWorkbook, payrollWorkbook } from "../tupad-import/fixtures";
import { parseTupadWorkbook, dateOnly, recordedMoney } from "../../src/features/tupad/import/parse";
import { mayPreviewImport, previewSourceKey } from "../../src/features/tupad/import/model";
import { getTupadImportCapabilities } from "../../src/features/tupad/demo-capabilities";
import { dashboardContext } from "../dashboard/fixtures";
import { safeWorkbookError } from "../../src/features/tupad/import/ooxml";
const digest="a".repeat(64),now="2026-10-19T00:00:00Z";
const parse=(workbook=payrollWorkbook(),file="2026Record300_292.xlsx")=>parseTupadWorkbook(workbook,file,digest,now);

test("both historical sheets map exact typo, preserve trailing whitespace and do not invent payroll/status",()=>{
  const result=parse(historicalWorkbook(),"2024and2025_fromDOLE.xlsx");
  assert.deepEqual(result.records.map(row=>row.year),[2024,2025]);
  for(const row of result.records){assert.equal(row.category,"Beneficiaries");assert.equal(row.fields.middleName,"Example");assert.equal(row.fields.daysWorked,null);assert.equal(row.fields.totalAmount,null);assert.equal(row.workflowStatus,null);assert.equal(row.sourceRow,2);}
  assert.equal(result.records[0].sourceSheet,"2024 ");assert.ok(result.batches.every(batch=>batch.officialBatchNumber===null&&batch.provenance==="DOLE historical administrative group"));
  assert.notEqual(result.batches[0].sourceBatchId,result.batches[1].sourceBatchId);
});
for(const [file,label,full]of [["2026Record300_292.xlsx","2026 Batch 300–292",true],["2026Record988_952.xlsx","2026 Batch 988–952",false]] as const)test(`${file}: correct batch and both classifications without status inference`,()=>{
  const result=parse(payrollWorkbook(full),file);assert.equal(result.records.length,28);assert.ok(result.batches.every(batch=>batch.label===label&&batch.officialBatchNumber===null));
  assert.equal(result.records.filter(row=>row.category==="Beneficiaries").length,14);assert.equal(result.records.filter(row=>row.category==="Applicants").length,14);
  assert.ok(result.records.every(row=>row.workflowStatus===null&&row.reasonNotWorking===null));
  assert.equal(result.records[0].fields.totalAmount,full?"5702.50":null);
  assert.equal(result.records.find(row=>row.category==="Applicants")!.participation,"Didn't Work");
  assert.equal(result.batches[0].sourceBatchId,result.batches[1].sourceBatchId);
  assert.notEqual(result.batches[0].id,result.batches[1].id);
  assert.ok(result.excluded.some(row=>row.reason==="Total / subtotal"));assert.ok(!result.records.some(row=>row.sourceRow===35));assert.ok(result.records.some(row=>row.sourceRow===18));
});
test("source rows and explicit official batch metadata remain independent of filename numbers",()=>{
  const workbook=payrollWorkbook();workbook.sheets[0].rows.find(row=>row.number===11)!.cells.C={value:"DOLE-TEST-01"};const result=parse(workbook);
  assert.equal(result.batches[0].officialBatchNumber,"DOLE-TEST-01");assert.equal(result.batches[1].officialBatchNumber,null);
  assert.deepEqual(result.batches[0].mapping.find(item=>item.field==="totalAmount"),{column:"P",field:"totalAmount",sourceHeader:"Total Amount"});
});
test("payroll totals under the birthdate column are excluded as summaries, not template or beneficiary rows",()=>{
  const workbook=payrollWorkbook();workbook.sheets[0].rows.push({number:36,cells:{M:{value:"TOTAL AMOUNT"},P:{value:"79835.00",formula:true}}});
  const result=parse(workbook);assert.equal(result.records.length,28);
  assert.deepEqual(result.excluded.find(row=>row.sheet==="PAYROLL"&&row.row===36),{sheet:"PAYROLL",row:36,reason:"Total / subtotal"});
  workbook.sheets[0].rows[5].cells.D={value:"Total Amount"};
  assert.equal(parse(workbook).records.length,28,"A real numbered named record must never be excluded by a total-like name");
});
test("formulas use cached text with review warnings and never calculate or release",()=>{
  const workbook=payrollWorkbook();workbook.sheets[0].rows.find(row=>row.number===18)!.cells.P={value:"0",numeric:true,formula:true};const record=parse(workbook).records[0];
  assert.equal(record.fields.totalAmount,"0.00");assert.equal(record.workflowStatus,null);assert.equal(record.validation,"warning");assert.ok(record.issues.some(issue=>issue.includes("formula not executed")));assert.ok(record.issues.some(issue=>issue.includes("Zero total")));
});
test("invalid dates, amounts, workdays and cell types are visible rejections",()=>{
  for(const [field,value]of [["M","2024-02-30"],["P","-1"],["O","1.234"],["N","1.5"]]){const workbook=payrollWorkbook();workbook.sheets[0].rows.find(row=>row.number===18)!.cells[field]={value};assert.equal(parse(workbook).records[0].validation,"rejected");}
  const workbook=payrollWorkbook();workbook.sheets[0].rows.find(row=>row.number===18)!.cells.K={value:"1",invalid:true};assert.equal(parse(workbook).records[0].validation,"rejected");
});
test("date-only serial systems, leap-year bug and ambiguous text are handled conservatively",()=>{
  assert.equal(dateOnly({value:"1",numeric:true},false,false),"1900-01-01");assert.equal(dateOnly({value:"60",numeric:true},false,false),null);
  assert.equal(dateOnly({value:"0",numeric:true},true,false),"1904-01-01");assert.equal(dateOnly({value:"01/15/1990"},false,true),"1990-01-15");
  assert.equal(dateOnly({value:"01/02/1990"},false,false),null);assert.equal(dateOnly({value:"2024-02-30"},false,true),null);
  assert.equal(recordedMoney("₱ 1,234.50"),"1234.50");assert.equal(recordedMoney("1e3"),null);assert.equal(recordedMoney("-1"),null);
});
test("unambiguous slash dates normalize with review, never guess ordering or repair invalid dates",()=>{
  for(const [source,expected]of [["23/04/1987","1987-04-23"],["04/23/1987","1987-04-23"]]){
    assert.equal(dateOnly({value:source},false,false),expected);
    const workbook=historicalWorkbook();workbook.sheets[0].rows[1].cells.F={value:source};
    const record=parse(workbook,"2024and2025_fromDOLE.xlsx").records[0];
    assert.equal(record.fields.birthdate,expected);assert.equal(record.validation,"warning");
    assert.ok(record.issues.some(issue=>issue.includes("unambiguous text date normalized")));
  }
  for(const source of ["02/03/1987","31/02/1987","13/13/1987","0/15/1987","23/04/87"]){
    assert.equal(dateOnly({value:source},false,false),null);
  }
  assert.equal(dateOnly({value:"23/04/1987"},false,true),null,"Explicit month-first headers must not be overridden");
});
test("a recoverable text date never conceals an oversized source field or an Excel error",()=>{
  const workbook=historicalWorkbook();workbook.sheets[0].rows[1].cells.F={value:"23/04/1987"};
  workbook.sheets[0].rows[1].cells.C={value:"",invalid:true};
  const record=parse(workbook,"2024and2025_fromDOLE.xlsx").records[0];
  assert.equal(record.validation,"rejected");assert.equal(record.fields.middleName,null);
  assert.ok(record.issues.some(issue=>issue.startsWith("Middle name: unsupported")));
  workbook.sheets[0].rows[1].cells.F={value:"#VALUE!",invalid:true};
  const error=parse(workbook,"2024and2025_fromDOLE.xlsx").records[0];
  assert.equal(error.validation,"rejected");assert.equal(error.fields.birthdate,null);
  assert.ok(error.issues.some(issue=>issue.startsWith("Birthdate: unsupported")));
});
test("historical missing dates stay missing, while numeric dates and formula caches remain distinct",()=>{
  const workbook=historicalWorkbook();workbook.sheets[0].rows[1].cells.F={value:""};
  let record=parse(workbook,"2024and2025_fromDOLE.xlsx").records[0];
  assert.equal(record.fields.birthdate,null);assert.equal(record.validation,"valid");
  workbook.sheets[0].rows[1].cells.F={value:"1",numeric:true,formula:true};
  record=parse(workbook,"2024and2025_fromDOLE.xlsx").records[0];
  assert.equal(record.fields.birthdate,"1900-01-01");assert.equal(record.validation,"warning");
  assert.ok(record.issues.some(issue=>issue.includes("cached value requires review")));
});
test("duplicate candidates across classifications and years remain separate source rows with unset statuses",()=>{
  const workbook=payrollWorkbook();
  const first=workbook.sheets[0].rows[5];const second=workbook.sheets[1].rows[5];
  second.cells={...first.cells};
  const result=parse(workbook);
  const pair=result.records.filter(row=>row.sourceRow===18);
  assert.equal(pair.length,2);assert.notEqual(pair[0].id,pair[1].id);
  assert.notEqual(pair[0].category,pair[1].category);
  assert.ok(pair.every(row=>row.duplicateCandidates.includes(pair.find(other=>other.id!==row.id)!.id)&&row.workflowStatus===null&&row.reasonNotWorking===null));
});
test("numeric contact/ID formatting preserves explicit zeroes, does not guess lost digits",()=>{
  const workbook=payrollWorkbook();workbook.sheets[0].rows.find(row=>row.number===18)!.cells.K={value:"1234",numeric:true,format:"00000000000"};
  assert.equal(parse(workbook).records[0].fields.contact,"00000001234");
});
test("duplicate candidates and repeat participation are retained across batches, with bounded warnings",()=>{
  const existing=parse().records;const result=parseTupadWorkbook(payrollWorkbook(false),"2026Record988_952.xlsx","b".repeat(64),now,existing);
  assert.equal(result.records.length,28);assert.ok(result.records.every(row=>row.duplicateCandidates.length>0&&row.duplicateCandidates.length<=10));
  assert.ok(result.records.every(row=>row.issues.some(issue=>issue.includes("legitimate repeat participation"))));
});
test("identical bytes in differently named batches are not duplicate source submissions",()=>{
  const first=parse();const second=parse(payrollWorkbook(),"2026Record988_952.xlsx");
  assert.notEqual(previewSourceKey(first.sourceFile,digest),previewSourceKey(second.sourceFile,digest));
  assert.notEqual(first.records[0].id,second.records[0].id);
});
test("unsupported workbook names, sheets and ambiguous headers fail safely",()=>{
  assert.throws(()=>parse(payrollWorkbook(),"other.xlsx"));const workbook=payrollWorkbook();workbook.sheets[0].name="Unknown";assert.throws(()=>parse(workbook));
  assert.equal(safeWorkbookError(new Error("SECRET-CREDENTIAL-TOKEN")),"Workbook could not be read safely. No records were accepted. Check its format or try a fresh .xlsx copy.");
});
test("import permission, ACTIVE status and TUPAD assignments are all required",()=>{
  const context=dashboardContext("ADMIN",["TUPAD"]);context.permissions=["tupad.view","tupad.create"];
  assert.equal(getTupadImportCapabilities(context).import,false);context.permissions=[...context.permissions,"tupad.import"];assert.equal(getTupadImportCapabilities(context).import,true);
  context.programs=[];assert.equal(getTupadImportCapabilities(context).import,false);
  context.programs=["TUPAD"];Object.assign(context.profile,{accountStatus:"DISABLED"});assert.equal(getTupadImportCapabilities(context).import,false);
  assert.equal(mayPreviewImport({view:false,import:true}),false);
});
test("local preview code has no database actions, storage, network uploads or personal-record logging",()=>{
  for(const file of ["src/features/tupad/import/model.ts","src/features/tupad/import/parse.ts","src/features/tupad/import/ooxml.ts",... ["preview-session.tsx","records-workspace.tsx","import-dialog.tsx","record-detail.tsx"].map(file=>`tests/tupad-import/preview/${file}`)]){const source=readFileSync(file,"utf8");assert.doesNotMatch(source,/localStorage|sessionStorage|indexedDB|console\.|fetch\(|XMLHttpRequest|@\/db|persistence\/actions|dangerouslySetInnerHTML/);}
});

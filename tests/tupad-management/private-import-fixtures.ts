import { randomUUID } from "node:crypto";
import { payrollWorkbook, historicalWorkbook } from "../tupad-import/fixtures";
import { preparePrivateImport, privateDigest, privateIssueDigest, type PrivateReview } from "../../src/features/tupad/management/private-import-review";
import type { PrivateTupadPlan } from "../../src/features/tupad/management/private-migration";

/** Fictional workbook structure only; never reads original operator workbooks. */
export function privateImportFixture(fullSize=false) {
  const inputs=[{file:"2026Record300_292.xlsx",workbook:payrollWorkbook(),fingerprint:""},{file:"2026Record988_952.xlsx",workbook:payrollWorkbook(false),fingerprint:""},{file:"2024and2025_fromDOLE.xlsx",workbook:historicalWorkbook(),fingerprint:""}];
  if(fullSize){
    const counts=[[292,8],[952,36],[823,2372]];
    for(const [bookIndex,input]of inputs.entries())for(const [sheetIndex,sheet]of input.workbook.sheets.entries()){
      const historical=bookIndex===2,template=sheet.rows.find(row=>row.number===(historical?2:18))!;
      sheet.rows=sheet.rows.filter(row=>row.number<(historical?2:18));
      for(let n=0;n<counts[bookIndex][sheetIndex];n++){
        const cells=structuredClone(template.cells);
        if(historical){cells.D.value=`Fictional Registry ${bookIndex}-${sheetIndex}-${n}`;}
        else {cells.A.value=String(n+1);cells.B.value=`SYNTHETIC-${bookIndex}-${sheetIndex}-${n}`;cells.C.value=`Fictional Family ${bookIndex}-${sheetIndex}-${n}`;}
        sheet.rows.push({number:(historical?2:18)+n,cells});
      }
    }
  }
  const formula=inputs[0].workbook.sheets[0].rows.find(row=>row.number===18)!;
  formula.cells.P={...formula.cells.P,formula:true};
  inputs[2].workbook.sheets[0].rows.find(row=>row.number===2)!.cells.F={value:"15/01/1990"};
  for(const input of inputs)input.fingerprint=privateDigest(input.workbook);
  const artifacts=Object.fromEntries(inputs.map(input=>[input.file,input.fingerprint]));
  return {inputs,artifacts,plan:preparePrivateImport(inputs,"synthetic",artifacts)};
}
export function syntheticReviews(plan:PrivateTupadPlan):PrivateReview[] {
  return plan.rows.filter(row=>row.validation==='warning').map((row,index)=>({request_id:randomUUID(),source_file:row.sourceFile,source_sheet:row.sourceSheet,source_row:row.sourceRow,source_artifact_sha256:plan.artifacts[row.sourceFile],issue_digest:privateIssueDigest(row),revision:1,disposition:index===0?'defer':'approve'}));
}

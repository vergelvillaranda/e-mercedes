/** Explicit operator-only in-memory bridge. Private input arrives on stdin,
 * never argv/files. Output is a strict allowlist of non-identifying metadata. */
import { parseTupadWorkbook } from "../../src/features/tupad/import/parse";
import type { ImportWorkbook } from "../../src/features/tupad/import/model";
async function main(){
  if(process.argv.slice(2).join(" ")!=="--operator-source-audit")throw new Error();
  const chunks:Buffer[]=[];let size=0;
  for await(const chunk of process.stdin){size+=chunk.length;if(size>32*1024*1024)throw new Error();chunks.push(chunk);}
  const input=JSON.parse(Buffer.concat(chunks).toString("utf8")) as {file:string;workbook:ImportWorkbook};
  const result=parseTupadWorkbook(input.workbook,input.file,"a".repeat(64),"2026-10-19T00:00:00Z");
  const codes=(issues:string[])=>[
    [/unambiguous text date normalized/,"TEXT_DATE_REVIEW"],
    [/invalid or ambiguous date/,"INVALID_DATE"],
    [/unsupported cell type/,"INVALID_CELL"],
    [/formula not executed/,"FORMULA_REVIEW"],
    [/Possible duplicate/,"DUPLICATE_REVIEW"],
    [/Name incomplete/,"INCOMPLETE_NAME"],
    [/Source year/,"YEAR_MISMATCH"],
  ].flatMap(([pattern,code])=>issues.some(issue=>(pattern as RegExp).test(issue))?[code as string]:[]);
  process.stdout.write(JSON.stringify({
    rows:result.records.map(row=>({sheet:row.sourceSheet,row:row.sourceRow,validation:row.validation,category:row.category,year:row.year,issues:codes(row.issues),duplicateCount:row.duplicateCandidates.length})),
    excluded:result.excluded,
    batches:result.batches.map(batch=>({sheet:batch.sourceSheet,label:batch.label,year:batch.year,category:batch.category,records:batch.recordCount,officialBatchPresent:batch.officialBatchNumber!==null})),
    workflowAlwaysUnset:result.records.every(row=>row.workflowStatus===null&&row.reasonNotWorking===null),
    historicalPayrollAlwaysNull:result.records.filter(row=>row.year!==2026).every(row=>row.fields.daysWorked===null&&row.fields.dailyWage===null&&row.fields.totalAmount===null),
    same2026SourceBatch:result.batches.filter(batch=>batch.year===2026).every(batch=>batch.sourceBatchId===result.batches[0].sourceBatchId),
  }));
}
main().catch(()=>{process.stderr.write("SOURCE_AUDIT_FAILED: private details withheld.\n");process.exitCode=1;});

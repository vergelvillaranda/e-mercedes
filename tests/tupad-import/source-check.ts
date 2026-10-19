import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { APPROVED_WORKBOOKS, IMPORT_LIMITS } from "../../src/features/tupad/import/model";

/** Explicit operator-source verification, NOT synthetic regression fixtures.
 * Browser-local preview only, never accepted. No screenshots/traces, raw errors,
 * record contents, extracted files or snapshots are produced. Only structural
 * metadata is compared with an independent stdlib OOXML inspection. */
export async function checkOperatorSources(page:Page,origin:string){
  await page.context().addCookies([{name:"tupad-private-parser-test",value:"synthetic-only",url:origin}]);
  const env:NodeJS.ProcessEnv={NODE_ENV:"test"};for(const key of ["PATH","HOME","LANG"])if(process.env[key])env[key]=process.env[key];
  const audited=spawnSync("python3",["tests/tupad-import/source-audit.py","--operator-source-audit"],{encoding:"utf8",maxBuffer:8*1024*1024,env,timeout:90000});
  assert.ok(!audited.error,"Independent source audit could not start; private details withheld.");
  assert.equal(audited.status,0,"Independent source audit failed; private details withheld.");
  type MetadataRow={sheet:string;row:number;validation:string;category:string;year:number;issues:string[];duplicateCount:number};
  type SourceSheet={sheet:string;sourceRows:number[];counts:Record<string,number>;exclusionCounts:Record<string,number>;review:{row:number;column:string;issue:string}[]};
  const audit=JSON.parse(audited.stdout) as {books:{file:string;sheets:SourceSheet[];parser:{rows:MetadataRow[];excluded:{sheet:string;row:number;reason:string}[]}}[];sourceRecords:number;uniqueSourceReferences:number;duplicates:unknown;candidateRows:number;crossClassificationRows:number};
  assert.equal(audit.sourceRecords,audit.uniqueSourceReferences);
  process.stdout.write(JSON.stringify({independentSourceRecords:audit.sourceRecords,uniqueSourceReferences:audit.uniqueSourceReferences,duplicatePairsByScope:audit.duplicates,candidateRows:audit.candidateRows,crossClassificationRows:audit.crossClassificationRows})+"\n");
  const mutations:string[]=[];
  const listener=(request:import("@playwright/test").Request)=>{if(request.method()!=="GET")mutations.push("Unexpected mutation request");};
  page.on("request",listener);
  try{
    for(const name of APPROVED_WORKBOOKS){
      const path="/home/vergelvillaranda/peso-private-imports/"+name;
      assert.ok(statSync(path).size<=IMPORT_LIMITS.fileBytes);
      await page.goto(origin+"/programs/tupad/beneficiaries");
      await page.getByRole("button",{name:"Import Excel · local preview",exact:true}).click();
      await page.getByLabel("Choose approved Excel workbook").setInputFiles({name,mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer:readFileSync(path)});
      let result:{ready:boolean;failed?:boolean;counts?:number[]}={ready:false};
      await expect.poll(async()=>{
        result=await page.evaluate(()=>{
          const dialog=document.querySelector('[role="dialog"]');
          if(dialog?.querySelector('[role="alert"]'))return {ready:true,failed:true};
          const text=Array.from(dialog?.querySelectorAll('[role="status"]')??[],node=>node.textContent??"").find(text=>/^\d+ Beneficiaries ·/.test(text));
          const match=text?.match(/^(\d+) Beneficiaries · (\d+) Applicants\. (\d+) valid · (\d+) warning · (\d+) rejected\./);
          return match?{ready:true,counts:match.slice(1).map(Number)}:{ready:false};
        });return result.ready;
      },{timeout:30000}).toBe(true);
      assert.equal(result.failed,undefined,"Operator source could not be parsed. Contents withheld.");
      assert.ok(result.counts&&result.counts[0]+result.counts[1]>0);
      assert.equal(await page.getByRole("checkbox").isChecked(),false);
      const reference=audit.books.find(book=>book.file===name)!;
      const region=page.getByRole("region",{name:"TUPAD import validation rows",exact:true});
      await region.getByLabel("Rows per page",{exact:true}).selectOption("50");
      const found:{sheet:string;row:number;validation:string;category:string}[]=[];
      // Read only the coordinate, fixed validation badge and classification.
      // Never request names, details, table snapshots or full table contents.
      for(let index=0;index<Math.ceil(reference.parser.rows.length/50);index++){
        await expect(region.getByRole("status")).toHaveText(`${index*50+1}–${Math.min((index+1)*50,reference.parser.rows.length)} of ${reference.parser.rows.length} records`);
        found.push(...await region.getByRole("table").evaluate(table=>Array.from(table.querySelectorAll("tbody tr"),row=>{
          const coordinate=row.querySelector("td:first-child")?.textContent??"",separator=coordinate.lastIndexOf(" · ");
          const validation=row.querySelector("td:nth-child(4) [data-slot=badge]")?.textContent??row.querySelector("td:nth-child(4) span")?.textContent??"";
          return {sheet:coordinate.slice(0,separator),row:Number(coordinate.slice(separator+3)),validation,category:row.querySelector("td:nth-child(3)")?.textContent??""};
        })));
        if(index+1<Math.ceil(reference.parser.rows.length/50))await region.getByRole("button",{name:"Next",exact:true}).click();
      }
      assert.deepEqual(found,reference.parser.rows.map(({sheet,row,validation,category})=>({sheet,row,validation,category})),"Browser source-row metadata differs from independent reconciliation");
      assert.equal(new Set(found.map(row=>JSON.stringify([row.sheet,row.row]))).size,found.length);
      await page.getByText(/^Excluded blank, template and total rows \(/).click();
      const excludedRegion=page.getByRole("region",{name:"Excluded source rows",exact:true});
      await excludedRegion.getByLabel("Rows per page",{exact:true}).selectOption("50");
      const excluded:{sheet:string;row:number;reason:string}[]=[];
      for(let index=0;index<Math.ceil(reference.parser.excluded.length/50);index++){
        await expect(excludedRegion.getByRole("status")).toHaveText(`${index*50+1}–${Math.min((index+1)*50,reference.parser.excluded.length)} of ${reference.parser.excluded.length} records`);
        excluded.push(...await excludedRegion.getByRole("table").evaluate(table=>Array.from(table.querySelectorAll("tbody tr"),row=>({sheet:row.querySelector("td:first-child")?.textContent??"",row:Number(row.querySelector("td:nth-child(2)")?.textContent),reason:row.querySelector("td:nth-child(3)")?.textContent??""}))));
        if(index+1<Math.ceil(reference.parser.excluded.length/50))await excludedRegion.getByRole("button",{name:"Next",exact:true}).click();
      }
      assert.deepEqual(excluded,reference.parser.excluded,"Excluded row references differ from independent source inspection");
      for(const sheet of reference.sheets)process.stdout.write(JSON.stringify({operatorSourcePreview:name,sheet:sheet.sheet,records:sheet.sourceRows.length,counts:sheet.counts,excluded:sheet.exclusionCounts,review:sheet.review,rowReferencesReconciled:true,accepted:false,recordsDisclosed:false})+"\n");
      assert.equal(await page.getByRole("checkbox").isChecked(),false);
      assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
      // Destroy this entire page's ephemeral state before reading another file.
      await page.goto(origin+"/dashboard");
    }
    assert.deepEqual(mutations,[]);
  }finally{page.off("request",listener);await page.context().clearCookies({name:"tupad-private-parser-test"});await page.goto(origin+"/dashboard").catch(()=>{});}
}

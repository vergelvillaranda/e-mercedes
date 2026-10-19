import assert from "node:assert/strict";
import { expect, type Page } from "@playwright/test";
import { historicalWorkbook, payrollWorkbook, xlsxFixture } from "../tupad-import/fixtures";

/** Actual compiled application components/routes; Auth mocked, server egress
 * denied. Only generated fictional XLSX bytes. No traces or record snapshots. */
export async function runTupadImportAcceptance(page:Page,origin:string,report:(name:string,run:()=>Promise<void>)=>Promise<void>){
  await page.context().addCookies([{name:"tupad-private-parser-test",value:"synthetic-only",url:origin}]);
  const path="/programs/tupad/beneficiaries",file="2026Record300_292.xlsx";
  const mutations:string[]=[];
  const listener=(request:import("@playwright/test").Request)=>{if(request.method()!=="GET")mutations.push(new URL(request.url()).pathname);};
  page.on("request",listener);
  const scenario=async(name:string,run:()=>Promise<void>)=>{let failed=false;await report(name,async()=>{try{await run();}catch(error){failed=true;process.stdout.write(JSON.stringify({syntheticImportAssertion:error instanceof Error?error.message.slice(0,1300):"Assertion failed"})+"\n");throw error;}});if(failed)throw new Error("Synthetic TUPAD import scenario failed; subsequent dependent scenarios stopped.");};
  const scope=async(value="full")=>{await page.context().addCookies([{name:"tupad-preview-scope",value,url:origin}]);};
  const visit=async()=>{await scope();await page.goto(origin+path);await expect(page.getByRole("heading",{name:"TUPAD Beneficiaries",exact:true})).toBeVisible();};
  const open=async()=>{await page.getByRole("button",{name:"Import Excel · local preview",exact:true}).click();await expect(page.getByRole("dialog",{name:"Review TUPAD Excel locally",exact:true})).toBeVisible();};
  const upload=async(buffer= xlsxFixture(payrollWorkbook()),name=file)=>{await page.getByLabel("Choose approved Excel workbook").setInputFiles({name,mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer});};
  const accept=async()=>{await page.getByRole("checkbox").check();await page.getByRole("button",{name:"Accept local-only preview",exact:true}).click();await expect(page.getByRole("dialog")).toHaveCount(0);};
  try{
    await scenario("TUPAD guarded destinations, accessible sidebar disclosure and zero local-preview state",async()=>{
      await page.setViewportSize({width:1440,height:900});await page.emulateMedia({reducedMotion:"reduce"});await visit();
      const branch=page.getByRole("button",{name:"TUPAD Management",exact:true});await expect(branch).toHaveAttribute("aria-expanded","true");await branch.focus();await page.keyboard.press("Enter");await expect(branch).toHaveAttribute("aria-expanded","false");await page.keyboard.press("Enter");
      await expect(page.getByRole("navigation",{name:"Application navigation"}).getByRole("link",{name:"Beneficiaries",exact:true})).toHaveAttribute("aria-current","page");
      await expect(page.getByLabel("Temporary import privacy notice")).toContainText("0 beneficiaries");
    });
    await scenario("local compressed payroll preview recognizes merged multi-row headers and requires deliberate acceptance",async()=>{
      await open();await upload();await expect(page.getByRole("dialog")).toContainText("14 Beneficiaries · 14 Applicants");
      await expect(page.getByRole("button",{name:"Accept local-only preview"})).toBeDisabled();
      await page.getByText("Batches and original field mapping",{exact:true}).click();await expect(page.getByRole("dialog")).toContainText("2026 Batch 300–292");await expect(page.getByRole("dialog")).toContainText("P · Total Amount");
      await accept();await expect(page.getByLabel("Temporary import privacy notice")).toContainText("14 beneficiaries");
      await expect(page.getByRole("button",{name:"Import Excel · local preview"})).toBeFocused();
    });
    await scenario("local table filters, sorting, pagination and source details preserve no-payment semantics",async()=>{
      const table=page.getByRole("region",{name:"TUPAD beneficiaries local preview",exact:true});
      await table.getByRole("button",{name:"Next",exact:true}).click();await expect(table).toContainText("11–14 of 14 records");
      await table.getByRole("button",{name:"Sort by Name",exact:true}).click();await expect(table).toContainText("1–10 of 14 records");
      await page.getByLabel("Year",{exact:true}).selectOption("2026");await page.getByLabel("Batch",{exact:true}).selectOption({label:"2026 Batch 300–292 · PAYROLL"});
      await page.getByRole("searchbox").fill("Fixture 03");await expect(table).toContainText("1–1 of 1 records");
      const trigger=table.getByRole("button",{name:/View source row/});await trigger.click();
      const dialog=page.getByRole("dialog");await expect(dialog.getByRole("heading",{name:"TUPAD local source record",exact:true})).toBeFocused();await expect(dialog).toContainText("5702.50");await expect(dialog).toContainText("2026Record300_292.xlsx");
      await expect(dialog.locator("dl div").filter({has:page.locator("dt",{hasText:/^Workflow status$/})}).locator("dd")).toHaveText("Not provided");
      await page.keyboard.press("Escape");await expect(trigger).toBeFocused();await expect(page.getByRole("searchbox")).toHaveValue("Fixture 03");
    });
    await scenario("beneficiaries/applicants and browser back-forward share only in-memory source records",async()=>{
      const nav=page.getByRole("navigation",{name:"TUPAD management views",exact:true});await nav.getByRole("link",{name:"Applicants",exact:true}).click();
      await expect(page.getByRole("heading",{name:"TUPAD Applicants",exact:true})).toBeVisible();await expect(page.getByLabel("Temporary import privacy notice")).toContainText("14 applicants");await expect(page.getByRole("table")).toContainText("Didn't Work");
      await page.goBack();await expect(page.getByRole("heading",{name:"TUPAD Beneficiaries",exact:true})).toBeVisible();await expect(page.getByLabel("Temporary import privacy notice")).toContainText("14 beneficiaries");
      await page.goForward();await expect(page.getByLabel("Temporary import privacy notice")).toContainText("14 applicants");
    });
    await scenario("exact workbook resubmission is refused without duplicate source rows",async()=>{
      await open();await upload();await expect(page.getByRole("alert")).toContainText("already been accepted");
      await page.getByRole("dialog").getByRole("button",{name:"Close",exact:true}).click();await expect(page.getByLabel("Temporary import privacy notice")).toContainText("14 applicants");
    });
    await scenario("registry-only 2026 payroll variant preserves null money and warns about legitimate repeated IDs",async()=>{
      await open();await upload(xlsxFixture(payrollWorkbook(false)),"2026Record988_952.xlsx");
      await expect(page.getByRole("dialog")).toContainText("2026Record988_952.xlsx");await expect(page.getByRole("dialog")).toContainText("Review suggested — no merge");
      await accept();await expect(page.getByLabel("Temporary import privacy notice")).toContainText("28 applicants");
    });
    await scenario("content equality across two named batches never merges or drops legitimate source participation",async()=>{
      await open();await upload(xlsxFixture(payrollWorkbook()),"2026Record988_952.xlsx");await expect(page.getByRole("dialog")).toContainText("14 Beneficiaries · 14 Applicants");
      await expect(page.getByRole("alert")).toHaveCount(0);await page.keyboard.press("Escape");await page.getByRole("button",{name:"Discard preview",exact:true}).click();
    });
    await scenario("historical shared-string workbook handles both years and Middle Namr without invented payroll",async()=>{
      await visit();await open();await upload(xlsxFixture(historicalWorkbook(),{},true),"2024and2025_fromDOLE.xlsx");await expect(page.getByRole("dialog")).toContainText("2 Beneficiaries · 0 Applicants");
      await page.getByText("Batches and original field mapping",{exact:true}).click();await expect(page.getByRole("dialog")).toContainText("Middle Namr → Middle name");
      await accept();await page.getByLabel("Year",{exact:true}).selectOption("2024");await expect(page.getByRole("table")).toContainText("Registry 2024");
      await page.getByRole("button",{name:/View source row/}).click();const dialog=page.getByRole("dialog");await expect(dialog).toContainText("Example");
      await expect(dialog.locator("dl div").filter({has:page.locator("dt",{hasText:/^Days worked$/})}).locator("dd")).toHaveText("Not provided");await page.keyboard.press("Escape");
    });
    await scenario("preview warning/rejection counts retain invalid source rows for review but cannot accept them",async()=>{
      await visit();await open();const workbook=payrollWorkbook();workbook.sheets[0].rows.find(row=>row.number===18)!.cells.P={value:"-4"};
      await upload(xlsxFixture(workbook));await expect(page.getByRole("dialog")).toContainText("1 rejected");await page.getByLabel("Validation",{exact:true}).selectOption("rejected");
      await expect(page.getByRole("table")).toContainText("invalid, negative or unsupported precision");await accept();await expect(page.getByLabel("Temporary import privacy notice")).toContainText("13 beneficiaries");
    });
    await scenario("text-date recovery stays reviewable and cannot hide an oversized historical cell",async()=>{
      await visit();await open();const workbook=historicalWorkbook();
      workbook.sheets[0].rows[1].cells.F={value:"23/04/1987"};
      workbook.sheets[1].rows[1].cells.F={value:"23/04/1987"};
      workbook.sheets[1].rows[1].cells.C={value:"X".repeat(2049)};
      await upload(xlsxFixture(workbook,{},true),"2024and2025_fromDOLE.xlsx");
      await expect(page.getByRole("dialog")).toContainText("0 valid · 1 warning · 1 rejected");
      await expect(page.getByRole("table")).toContainText("unambiguous text date normalized");
      await expect(page.getByRole("table")).toContainText("Middle name: unsupported cell type, size or control characters");
      await accept();await expect(page.getByLabel("Temporary import privacy notice")).toContainText("1 beneficiaries");
      await page.getByRole("button",{name:/View source row/}).click();
      await expect(page.getByRole("dialog")).toContainText("1987-04-23");await page.keyboard.press("Escape");
    });
    await scenario("oversized whitespace-only optional cells remain missing rather than rejecting a source record",async()=>{
      await visit();await open();const workbook=historicalWorkbook();
      workbook.sheets[0].rows[1].cells.C={value:" \n\t".repeat(1000)};
      workbook.sheets[0].rows[1].cells.F={value:"23/04/1987"};
      await upload(xlsxFixture(workbook,{},true),"2024and2025_fromDOLE.xlsx");
      await expect(page.getByRole("dialog")).toContainText("1 valid · 1 warning · 0 rejected");
      await accept();await expect(page.getByLabel("Temporary import privacy notice")).toContainText("2 beneficiaries");
      await page.getByLabel("Year",{exact:true}).selectOption("2024");await page.getByRole("button",{name:/View source row/}).click();
      const dialog=page.getByRole("dialog");
      await expect(dialog.locator("dl div").filter({has:page.locator("dt",{hasText:/^Middle name$/})}).locator("dd")).toHaveText("Not provided");
      await page.keyboard.press("Escape");
    });
    await scenario("unaccepted preview dismissal requires confirmation and restores focus",async()=>{
      await visit();await open();await upload();await expect(page.getByRole("dialog")).toContainText("14 Beneficiaries");await page.keyboard.press("Escape");
      await expect(page.getByRole("alertdialog")).toBeVisible();await page.getByRole("alertdialog").getByRole("button",{name:"Cancel",exact:true}).click();await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");await page.getByRole("button",{name:"Discard preview",exact:true}).click();await expect(page.getByRole("dialog")).toHaveCount(0);await expect(page.getByRole("button",{name:"Import Excel · local preview"})).toBeFocused();
    });
    for(const [name,buffer]of [
      ["malformed archive",Buffer.from("not an xlsx")],
      ["macros",xlsxFixture(payrollWorkbook(),{"xl/vbaProject.bin":"Never executed"})],
      ["path traversal",xlsxFixture(payrollWorkbook(),{"../escape.xml":"Never extracted"})],
      ["XML entities",xlsxFixture(payrollWorkbook(),{"xl/sharedStrings.xml":'<!DOCTYPE x [<!ENTITY y SYSTEM "file:///not-read">]><sst/>'})],
      ["unbounded cell formats",xlsxFixture(payrollWorkbook(),{"xl/styles.xml":`<styleSheet><numFmts><numFmt numFmtId="164" formatCode="${"0".repeat(300)}"/></numFmts></styleSheet>`})],
      ["oversized input",Buffer.alloc(8*1024*1024+1)],
    ]as const)await scenario(`unsafe workbook rejected locally: ${name}`,async()=>{
      await visit();await open();await upload(buffer);await expect(page.getByRole("alert")).toBeVisible();await expect(page.getByRole("button",{name:"Accept local-only preview"})).toHaveCount(0);
    });
    await scenario("tab-hidden privacy boundary clears previews, and reload/leave do not restore private data",async()=>{
      await visit();await open();await upload();await expect(page.getByRole("dialog")).toContainText("14 Beneficiaries");await accept();
      await page.evaluate(()=>{Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});document.dispatchEvent(new Event("visibilitychange"));Reflect.deleteProperty(document,"visibilityState");});
      await expect(page.getByLabel("Temporary import privacy notice")).toContainText("0 beneficiaries");
      await open();await upload();await expect(page.getByRole("dialog")).toContainText("14 Beneficiaries");await accept();await page.reload();await expect(page.getByLabel("Temporary import privacy notice")).toContainText("0 beneficiaries");
      await open();await upload();await expect(page.getByRole("dialog")).toContainText("14 Beneficiaries");await accept();await page.goto(origin+"/dashboard");await page.goBack();await expect(page.getByLabel("Temporary import privacy notice")).toContainText("0 beneficiaries");
      assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
    });
    await scenario("readonly import controls are absent; anonymous, disabled and unassigned direct routes deny data",async()=>{
      await scope("readonly");await page.goto(origin+path);await expect(page.getByRole("heading",{name:"TUPAD Beneficiaries",exact:true})).toBeVisible();await expect(page.getByRole("button",{name:"Import Excel · local preview"})).toHaveCount(0);
      for(const value of ["anonymous","disabled","unassigned","denied"]){await scope(value);await page.goto(origin+path);assert.equal(new URL(page.url()).pathname,value==="anonymous"?"/login":"/access-denied");await expect(page.getByLabel("Choose approved Excel workbook")).toHaveCount(0);await expect(page.getByRole("table")).toHaveCount(0);}
    });
    for(const width of [320,390,768])await scenario(`local import views, keyboard disclosure and tables remain bounded at ${width}px`,async()=>{
      await page.setViewportSize({width,height:900});await visit();await open();await upload();await expect(page.getByRole("dialog")).toContainText("14 Beneficiaries");await accept();
      const bounds=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:Array.from(document.querySelectorAll("#workspace-content *")).filter(node=>{const rect=node.getBoundingClientRect();return rect.width>0&&rect.right>innerWidth+1;}).slice(0,8).map(node=>({tag:node.tagName,class:typeof node.className==="string"?node.className:"svg",right:node.getBoundingClientRect().right}))}));
      if(bounds.scroll>bounds.width)process.stdout.write(JSON.stringify({syntheticImportOverflow:bounds})+"\n");
      assert.ok(bounds.scroll<=bounds.width);
      const trigger=page.getByRole("button",{name:"Open navigation",exact:true});await trigger.click();const drawer=page.getByRole("dialog",{name:"Workspace navigation"});await expect(drawer.getByRole("button",{name:"TUPAD Management"})).toBeVisible();await page.keyboard.press("Escape");await expect(trigger).toBeFocused();
    });
    await scenario("local import makes no mutation requests or durable browser storage writes",async()=>{assert.deepEqual(mutations,[]);assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);assert.equal(new URL(page.url()).search,"");});
  }finally{page.off("request",listener);await page.context().clearCookies({name:"tupad-preview-scope"});await page.context().clearCookies({name:"tupad-private-parser-test"});}
}

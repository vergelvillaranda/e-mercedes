import {test as base,expect,type Page} from "@playwright/test";
const origin="http://127.0.0.1:4318",selection={type:"program-summary",program:"SPES",period:"all",status:"all"};
const test=base.extend<{offlineReports:void}>({offlineReports:[async({context,request},use)=>{
  expect(await(await request.get("/__r03/health")).json()).toEqual({r03SyntheticOnly:true,auth:"mocked",database:"memory",nextWireProtocol:false});const external:string[]=[];
  await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():(external.push("external request refused"),route.abort()));await use();expect(external).toEqual([]);
},{auto:true}]});
async function login(page:Page,scenario:Record<string,unknown>={}){
  await page.goto("/login");if(Object.keys(scenario).length)await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:scenario});
  await page.getByLabel("Email address").fill("operator@example.invalid");await page.getByLabel("Password",{exact:true}).fill("Synthetic-only-password-123!");await page.getByRole("button",{name:"Sign in",exact:true}).click();await expect(page).toHaveURL(origin+"/dashboard");
}
async function workspace(page:Page,scenario:Record<string,unknown>={},query=""){await login(page,scenario);await page.goto("/reports"+query);}
const generate=(page:Page)=>page.getByRole("button",{name:"Generate preview",exact:true});
const preview=(page:Page)=>page.getByRole("region",{name:"Synthetic report preview"});
const download=(page:Page)=>page.getByRole("button",{name:"Download summary CSV",exact:true});
const api=(page:Page,data:unknown=selection,operation="preview")=>page.request.post("/reports/"+operation,{headers:{Origin:origin},data});

test("reports initially disclose metadata only and clearly label synthetic content",async({page})=>{
  let calls=0;page.on("request",request=>{if(/\/reports\/(preview|export)$/.test(new URL(request.url()).pathname))calls++;});await workspace(page);
  await expect(page.getByRole("heading",{name:"Reports and Export",exact:true})).toBeVisible();await expect(page.getByLabel("Reports demonstration notice")).toContainText("Not an official office report");
  await expect(page.getByLabel("Program",{exact:true}).locator("option")).toHaveCount(8);await expect(preview(page)).toHaveCount(0);expect(calls).toBe(0);await expect(download(page)).toBeDisabled();
  await expect(page.getByLabel("Program",{exact:true}).locator("option").filter({hasText:/Job Seekers|Job Referrals/})).toHaveCount(0);
  expect(await page.locator("#r03-report-scope").textContent()).not.toContain("Beneficiary");
});
test("all seven available program summaries use canonical recorded statuses and exact counts",async({page})=>{
  await workspace(page);for(const program of ["TUPAD","SPES","LIVELIHOOD","OFW","TESDA","GIP","ARTA"]){
    await page.getByLabel("Program",{exact:true}).selectOption(program);await generate(page).click();await expect(preview(page)).toContainText("24 fictional records");await expect(preview(page).getByRole("table")).toHaveCount(1);await expect(generate(page)).toBeFocused();
  }
});
test("status changes invalidate stale preview and exported selection follows the current filter",async({page})=>{
  await workspace(page);await page.getByLabel("Program",{exact:true}).selectOption("SPES");await generate(page).click();await expect(preview(page)).toContainText("24 fictional records");
  await page.getByLabel("Recorded status",{exact:true}).selectOption("Completed");await expect(preview(page)).toHaveCount(0);await expect(download(page)).toBeDisabled();
  await generate(page).click();await expect(preview(page)).toContainText("6 fictional records");await expect(preview(page).getByRole("row")).toHaveCount(2);
});
test("month/date-only filtering, missing dates and known empty selections are explicit",async({page})=>{
  await workspace(page);await page.getByLabel("Program",{exact:true}).selectOption("LIVELIHOOD");await page.getByLabel("Reporting period",{exact:true}).selectOption("month");await page.getByLabel("Calendar month",{exact:true}).fill("2026-01");await generate(page).click();
  await expect(preview(page)).toContainText("11 fictional records");await expect(preview(page)).toContainText("1 records excluded for missing dates");await expect(preview(page)).toContainText("Date Filed");
  await page.getByLabel("Calendar month",{exact:true}).fill("2027-01");await generate(page).click();await expect(page.getByRole("heading",{name:"No matching demonstration records",exact:true})).toBeVisible();await expect(preview(page)).toContainText("0 fictional records");
});
test("undefined period sources show unavailable instead of invented totals",async({page})=>{
  await workspace(page);await page.getByLabel("Reporting period",{exact:true}).selectOption("month");await generate(page).click();await expect(page.getByRole("heading",{name:"Report unavailable",exact:true})).toBeVisible();await expect(page.getByText(/No structured, approved report-date field/)).toBeVisible();await expect(preview(page)).toHaveCount(0);await expect(download(page)).toBeDisabled();
});
test("ARTA displays five recorded fields without compliance inference or row-level exports",async({page})=>{
  await workspace(page);await page.getByLabel("Report type",{exact:true}).selectOption("arta-recorded");await generate(page).click();
  const table=preview(page).getByRole("table",{name:"Synthetic ARTA recorded fields"});await expect(table.getByRole("row")).toHaveCount(25);
  for(const column of ["Service/Transaction","Target Processing Days","Actual Days","Reporting Month","Recorded Status"])await expect(table.getByRole("columnheader",{name:column,exact:true})).toBeVisible();
  await expect(table.getByRole("row").filter({hasText:"Demonstration Transaction 07"})).toContainText("Compliant");await expect(preview(page)).toContainText("No comparison");
  const exported=await api(page,{...selection,type:"arta-recorded",program:"ARTA"},"export");expect(await exported.text()).not.toMatch(/Demonstration Transaction|Actual Days|Target Processing Days/);
});
test("CSV download has safe filename, UTF-8 BOM, stable columns and no restricted fields",async({page})=>{
  await workspace(page);await page.getByLabel("Program",{exact:true}).selectOption("SPES");await generate(page).click();await expect(preview(page)).toBeVisible();
  const waiting=page.waitForEvent("download");await download(page).click();const file=await waiting;expect(file.suggestedFilename()).toBe("e-peso-synthetic-program-summary-spes-all-periods.csv");
  const stream=await file.createReadStream();const chunks:Buffer[]=[];for await(const chunk of stream!)chunks.push(Buffer.from(chunk));const buffer=Buffer.concat(chunks);expect([...buffer.subarray(0,3)]).toEqual([239,187,191]);
  const csv=buffer.toString("utf8");expect(csv).toContain('"Recorded Status","Record Count"');expect(csv).toContain("SYNTHETIC DEMONSTRATION ONLY");expect(csv).not.toMatch(/Student 01|contact|allowance|sourceFile|00000000-/);
  await expect(page.getByRole("status").filter({hasText:"Synthetic summary CSV downloaded"})).toBeVisible();await expect(download(page)).toBeFocused();
});
test("VIEWER can open Reports but cannot generate or export by direct request",async({page})=>{
  await workspace(page,{role:"VIEWER",assignedSpes:true});await expect(generate(page)).toBeDisabled();await expect(download(page)).toBeDisabled();expect((await api(page)).status()).toBe(403);expect((await api(page,selection,"export")).status()).toBe(403);
});
test("STAFF can preview assigned programs but cannot export",async({page})=>{
  await workspace(page,{role:"STAFF",assignedSpes:true});await expect(page.getByLabel("Program",{exact:true}).locator("option")).toHaveCount(1);await generate(page).click();await expect(preview(page)).toContainText("24 fictional records");await expect(download(page)).toBeDisabled();expect((await api(page,selection,"export")).status()).toBe(403);
});
test("unassigned ADMIN and revoked SUPER_ADMIN grants cannot disclose counts or filenames",async({page})=>{
  await workspace(page,{role:"ADMIN"});await expect(page.getByRole("heading",{name:"No authorized program reports",exact:true})).toBeVisible();await expect(generate(page)).toBeDisabled();const denied=await api(page,selection,"export");expect(denied.status()).toBe(403);expect(denied.headers()["content-disposition"]).toBeUndefined();expect(await denied.text()).not.toMatch(/counts|rows|csv|total/);
  await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:{noReportExport:true}});await page.reload();await page.getByLabel("Program",{exact:true}).selectOption("SPES");await generate(page).click();await expect(preview(page)).toBeVisible();await expect(download(page)).toBeDisabled();expect((await api(page,selection,"export")).status()).toBe(403);
});
test("ENCODER, anonymous, disabled and missing report grants receive no report scope",async({page})=>{
  expect((await api(page)).status()).toBe(401);await page.goto("/reports");await expect(page).toHaveURL(/\/login\?next=%2Freports$/);await expect(page.locator("#r03-report-scope")).toHaveCount(0);
  await login(page,{role:"ENCODER",assignedSpes:true});await page.goto("/reports");await expect(page).toHaveURL(/\/access-denied$/);await expect(page.locator("#r03-report-scope")).toHaveCount(0);
  await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:{disabled:true}});expect((await api(page)).status()).toBe(403);
});
test("cross-program filters and forged report fields cannot bypass the server",async({page})=>{
  await workspace(page,{role:"STAFF",assignedSpes:true});expect((await api(page,{...selection,program:"TUPAD"})).status()).toBe(403);
  expect((await api(page,{...selection,actorId:"forged"})).status()).toBe(400);expect((await api(page,{...selection,status:"Certified"})).status()).toBe(400);
});
test("LMI remains unavailable with disabled PDF controls and custom layouts are not fabricated",async({page})=>{
  await workspace(page);await page.getByLabel("Report type",{exact:true}).selectOption("lmi");await expect(page.getByText(/LMI document unavailable/)).toBeVisible();
  for(const name of ["Previous PDF page","Next PDF page","Print PDF","Download PDF"])await expect(page.getByRole("button",{name,exact:true})).toBeDisabled();
  await page.getByLabel("Report type",{exact:true}).selectOption("custom");await expect(page.getByRole("heading",{name:"Custom reports unavailable",exact:true})).toBeVisible();
});
test("loading, sanitized failure and retry retain safe operational feedback",async({page})=>{
  await workspace(page);let release!:()=>void;const held=new Promise<void>(resolve=>{release=resolve;});let fail=true;
  await page.route("**/reports/preview",async route=>{if(fail){await held;await route.fulfill({status:503,json:{error:"SYNTHETIC_PRIVATE_PROVIDER_DETAIL"}});}else await route.continue();});
  await generate(page).click();await expect(page.getByLabel("Preparing synthetic report")).toBeVisible();release();await expect(page.getByRole("alert")).toContainText("Report unavailable");await expect(page.getByText("SYNTHETIC_PRIVATE_PROVIDER_DETAIL",{exact:true})).toHaveCount(0);
  fail=false;await page.getByRole("button",{name:"Try again",exact:true}).click();await expect(preview(page)).toBeVisible();
});
test("reports loading/error routes have no data payload and retry safely",async({page})=>{
  await workspace(page,{},"?loading");await expect(page.getByLabel("Loading reports workspace")).toBeVisible();await expect(page.locator("#r03-report-scope")).toHaveCount(0);
  await page.goto("/reports?error");await expect(page.getByRole("alert")).toContainText("Reports unavailable");await page.getByRole("button",{name:"Try again",exact:true}).click();await expect(generate(page)).toBeVisible();
});
for(const width of [375,768,1440])test(`reports controls, tables and keyboard focus work at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});await workspace(page);await generate(page).focus();await page.keyboard.press("Enter");await expect(preview(page)).toBeVisible();await expect(generate(page)).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.getByLabel("Report type",{exact:true}).selectOption("arta-recorded");await generate(page).click();await expect(preview(page)).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

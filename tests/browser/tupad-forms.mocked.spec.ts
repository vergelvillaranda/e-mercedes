import { isFixtureScriptChunk } from "./support/requests";
import { test as base, expect, type Page, type Locator } from "@playwright/test";

const origin="http://127.0.0.1:4318";
const fieldLabel=(label:string)=>new RegExp("^"+label.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"\\s*(?:\\(required\\))?$");
const test=base.extend<{offlineForms:void}>({offlineForms:[async({context,request},use)=>{
  expect(await(await request.get("/__r03/health")).json()).toEqual({r03SyntheticOnly:true,auth:"mocked",database:"memory",nextWireProtocol:false});
  const external:string[]=[];
  await context.route("**/*",route=>{
    if(new URL(route.request().url()).origin!==origin){external.push("External request refused");return route.abort();}
    return route.continue();
  });
  await use();expect(external).toEqual([]);
},{auto:true}]});
async function workspace(page:Page,scenario:Record<string,unknown>={}){
  await page.goto("/login");
  if(Object.keys(scenario).length)await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:scenario});
  await page.getByLabel("Email address").fill("operator@example.invalid");
  await page.getByLabel(fieldLabel("Password")).fill("Synthetic-only-password-123!");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page).toHaveURL(origin+"/dashboard");
  await page.goto("/programs/tupad");
}
const add=(page:Page)=>page.getByRole("button",{name:"Add TUPAD applicant (demo)",exact:true});
const form=(page:Page)=>page.getByRole("dialog");
const search=(page:Page)=>page.getByLabel("Search TUPAD demonstration records");
async function minimal(dialog:Locator,id="DEMO-NEW"){
  await dialog.getByLabel(fieldLabel("TUPAD ID")).fill(id);
  await dialog.getByLabel(fieldLabel("First name")).fill("Fictional");
  await dialog.getByLabel(fieldLabel("Last name")).fill("Applicant");
}
async function discard(page:Page){await page.getByRole("alertdialog").getByRole("button",{name:"Discard changes",exact:true}).click();await expect(form(page)).toHaveCount(0);}

test("forms: create covers all groups and optional fields, updates table/details, has no persistence or requests",async({page})=>{
  await workspace(page);
  const requests:string[]=[];page.on("request",r=>{ if(r.resourceType()!=="font"&&!isFixtureScriptChunk(r))requests.push(r.url()); });
  await add(page).click();const dialog=form(page);
  await expect(dialog).toHaveAccessibleName("Create TUPAD applicant · Demonstration");
  for(const group of ["Beneficiary information","Address","Program information"])await expect(dialog.getByRole("group",{name:group,exact:true})).toBeVisible();
  await expect(dialog.getByLabel("Source file",{exact:true})).toHaveCount(0);
  await expect(dialog.getByLabel("Source sheet",{exact:true})).toHaveCount(0);
  await expect(dialog.getByText(/provisionally required/)).toBeVisible();
  await minimal(dialog);await dialog.getByRole("button",{name:"Save record",exact:true}).click();
  await expect(dialog).toHaveCount(0);await expect(add(page)).toBeFocused();
  await expect(page.getByText(/Demo record created in this tab only/)).toBeVisible();
  await expect(page.getByLabel("Demonstration data notice")).toContainText("25 fictional records");
  await search(page).fill("demo-new");await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody")).toContainText("Fictional Applicant");
  await page.getByRole("button",{name:"View details for DEMO-NEW",exact:true}).click();
  await expect(form(page).getByText("Not provided",{exact:true})).toHaveCount(13);
  await form(page).getByRole("button",{name:"Back to records",exact:true}).click();
  expect(requests).toEqual([]);
  expect(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length}))).toEqual({local:0,session:0});
  await page.reload();await expect(page.getByLabel("Demonstration data notice")).toContainText("24 fictional records");
  await search(page).fill("demo-new");await expect(page.getByText("No matching records",{exact:true})).toBeVisible();
});

test("forms: invalid required fields show inline errors and focus the first invalid input",async({page})=>{
  await workspace(page);await add(page).click();const dialog=form(page);
  await dialog.getByRole("button",{name:"Save record",exact:true}).click();
  await expect(dialog.getByLabel(fieldLabel("TUPAD ID"))).toBeFocused();
  for(const name of ["TUPAD ID","First name","Last name"]){
    const input=dialog.getByLabel(fieldLabel(name));await expect(input).toHaveAttribute("aria-invalid","true");
    await expect(dialog.getByText(`${name} is required for this demo.`,{exact:true})).toBeVisible();
  }
  await dialog.getByRole("button",{name:"Cancel",exact:true}).click();await expect(dialog).toHaveCount(0);
});

test("forms: numeric and date validation never calculates an amount or status",async({page})=>{
  await workspace(page);await add(page).click();const dialog=form(page);await minimal(dialog);
  await dialog.getByLabel(fieldLabel("Days worked")).fill("-1");
  await dialog.getByLabel(fieldLabel("Daily wage (PHP)")).fill("1e3");
  await dialog.getByLabel(fieldLabel("Total amount (PHP)")).fill("1.234");
  await dialog.getByRole("button",{name:"Save record",exact:true}).click();
  for(const name of ["Days worked","Daily wage (PHP)","Total amount (PHP)"])await expect(dialog.getByLabel(fieldLabel(name))).toHaveAttribute("aria-invalid","true");
  await dialog.getByLabel(fieldLabel("Birthdate")).fill("2024-02-29");
  await dialog.getByLabel(fieldLabel("Days worked")).fill("0");
  await dialog.getByLabel(fieldLabel("Daily wage (PHP)")).fill("570.00");
  await dialog.getByLabel(fieldLabel("Total amount (PHP)")).fill("0.01");
  await expect(dialog.getByLabel(fieldLabel("Status"))).toHaveValue("Pending");
  await dialog.getByRole("button",{name:"Save record",exact:true}).click();await expect(dialog).toHaveCount(0);
  await search(page).fill("demo-new");await page.getByRole("button",{name:"View details for DEMO-NEW",exact:true}).click();
  await expect(form(page).getByText("0.01",{exact:true})).toBeVisible();await expect(form(page).getByText("Pending",{exact:true})).toHaveCount(2);
});

test("forms: edit prepopulates 17 manual fields and preserves read-only provenance in details",async({page})=>{
  await workspace(page);const trigger=page.getByRole("button",{name:"Edit DEMO-003",exact:true});await trigger.click();const dialog=form(page);
  const expected={"TUPAD ID":"DEMO-003","First name":"Demonstration","Middle name":"","Last name":"Beneficiary 03","Extension name":"","Sex":"Female (fictional)","Birthdate":"1990-01-15","Contact number":"DEMO-CONTACT-003 (not dialable)","Street":"Fictional Street 03","Barangay":"Demo Barangay C","Municipality":"Mercedes (demo)","Province":"Camarines Norte (demo)","Batch / Period":"Demo Batch A / 2026","Status":"Released","Days worked":"10","Daily wage (PHP)":"570.00","Total amount (PHP)":"5700.00"};
  for(const [label,value]of Object.entries(expected))await expect(dialog.getByLabel(fieldLabel(label))).toHaveValue(value);
  await dialog.getByLabel(fieldLabel("Middle name")).fill("Fictional");await dialog.getByLabel(fieldLabel("Extension name")).fill("Jr.");
  await dialog.getByLabel(fieldLabel("Total amount (PHP)")).fill("");
  await dialog.getByRole("button",{name:"Save record",exact:true}).click();await expect(dialog).toHaveCount(0);await expect(trigger).toBeFocused();
  await expect(page.locator("tbody")).toContainText("Demonstration Fictional Beneficiary 03 Jr.");
  await trigger.click();await expect(form(page).getByLabel(fieldLabel("Middle name"))).toHaveValue("Fictional");
  await expect(form(page).getByLabel(fieldLabel("Total amount (PHP)"))).toHaveValue("");
  await expect(form(page).getByLabel(fieldLabel("Status"))).toHaveValue("Released");
  await form(page).getByRole("button",{name:"Cancel",exact:true}).click();await expect(form(page)).toHaveCount(0);
  await page.getByRole("button",{name:"View details for DEMO-003",exact:true}).click();
  await expect(form(page).getByText("DEMO-ONLY-tupad-payroll.xlsx",{exact:true})).toBeVisible();
  await expect(form(page).getByText("DEMO Payroll",{exact:true})).toBeVisible();
});

test("forms: repeated TUPAD IDs retain separate participations and unambiguous controls",async({page})=>{
  await workspace(page);await add(page).click();const dialog=form(page);await minimal(dialog,"DEMO-001");
  await dialog.getByLabel(fieldLabel("Batch / Period")).fill("Fictional separate participation");
  await dialog.getByRole("button",{name:"Save record",exact:true}).click();
  await expect(dialog).toHaveCount(0);await expect(page.getByLabel("Demonstration data notice")).toContainText("25 fictional records");
  await search(page).fill("DEMO-001");await expect(page.locator("tbody tr")).toHaveCount(2);
  const original=page.getByRole("button",{name:"Edit DEMO-001 · Demonstration Beneficiary 01 · demo-tupad-1",exact:true});
  const separate=page.getByRole("button",{name:"Edit DEMO-001 · Fictional Applicant · demo-tupad-25",exact:true});
  await expect(original).toBeVisible();await separate.click();await expect(form(page).getByLabel(fieldLabel("Batch / Period"))).toHaveValue("Fictional separate participation");
  await form(page).getByRole("button",{name:"Cancel",exact:true}).click();await expect(separate).toBeFocused();
});

for(const close of ["Cancel","Escape","Close"] as const)test(`forms: ${close} protects dirty changes; Keep editing and Discard restore focus`,async({page})=>{
  await workspace(page);await add(page).focus();await page.keyboard.press("Enter");const dialog=form(page);
  await expect(dialog.getByLabel(fieldLabel("TUPAD ID"))).toBeFocused();
  await dialog.getByLabel(fieldLabel("First name")).fill("Unsaved fictional");
  const requestClose=async()=>close==="Escape"?page.keyboard.press("Escape"):dialog.getByRole("button",{name:close,exact:true}).click();
  await requestClose();const alert=page.getByRole("alertdialog");
  await expect(alert.getByRole("button",{name:"Keep editing",exact:true})).toBeFocused();
  await alert.getByRole("button",{name:"Keep editing",exact:true}).click();
  await expect(dialog.getByLabel(fieldLabel("First name"))).toHaveValue("Unsaved fictional");
  await requestClose();await discard(page);await expect(add(page)).toBeFocused();
  await add(page).click();await expect(form(page).getByLabel(fieldLabel("First name"))).toHaveValue("");
  await form(page).getByRole("button",{name:"Cancel",exact:true}).click();
});

test("forms: dirty browser reload prompts, cancelling preserves inputs and discard clears the guard",async({page})=>{
  await workspace(page);await add(page).click();await minimal(form(page));
  const prompt=page.waitForEvent("dialog");
  const reload=page.reload().catch(()=>null);const native=await prompt;
  expect(native.type()).toBe("beforeunload");await native.dismiss();await reload;
  await expect(form(page).getByLabel(fieldLabel("TUPAD ID"))).toHaveValue("DEMO-NEW");
  await form(page).getByRole("button",{name:"Cancel",exact:true}).click();await discard(page);
  await page.reload();await expect(page.getByRole("table")).toBeVisible();
});

test("forms: editing preserves search, sort and page, including when the changed row no longer matches",async({page})=>{
  await workspace(page);await search(page).fill("batch b");await expect(page.getByRole("status")).toContainText("of 12 records");
  const sort=page.getByRole("button",{name:"Sort by Beneficiary",exact:true});await sort.click();await sort.click();
  await page.getByRole("button",{name:"Next",exact:true}).click();await expect(page.getByText("Page 2 of 2",{exact:true})).toBeVisible();
  const trigger=page.getByRole("button",{name:"Edit DEMO-014",exact:true});await trigger.click();
  await form(page).getByLabel(fieldLabel("Street")).fill("Fictional updated street");
  await form(page).getByRole("button",{name:"Save record",exact:true}).click();await expect(trigger).toBeFocused();
  await expect(search(page)).toHaveValue("batch b");await expect(page.getByText("Page 2 of 2",{exact:true})).toBeVisible();await expect(sort.locator("..")).toHaveAttribute("aria-sort","descending");
  await trigger.click();await form(page).getByLabel(fieldLabel("Batch / Period")).fill("Demo other batch");
  await form(page).getByRole("button",{name:"Save record",exact:true}).click();await expect(form(page)).toHaveCount(0);
  await expect(search(page)).toBeFocused();await expect(search(page)).toHaveValue("batch b");await expect(page.getByText("Page 2 of 2",{exact:true})).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);
});

test("forms: status filter remains selected after an edited row leaves the result",async({page})=>{
  await workspace(page);const status=page.getByLabel(fieldLabel("Status"));await status.selectOption("Pending");
  await expect(page.locator("tbody tr")).toHaveCount(6);await page.getByRole("button",{name:"Edit DEMO-001",exact:true}).click();
  await form(page).getByLabel(fieldLabel("Status")).selectOption("Approved");await form(page).getByRole("button",{name:"Save record",exact:true}).click();
  await expect(status).toHaveValue("Pending");await expect(page.locator("tbody tr")).toHaveCount(5);await expect(search(page)).toBeFocused();
});

test("forms: cancelling a dirty edit preserves the original record and restores its action",async({page})=>{
  await workspace(page);const trigger=page.getByRole("button",{name:"Edit DEMO-003",exact:true});await trigger.click();
  await form(page).getByLabel(fieldLabel("First name")).fill("Discarded fictional name");
  await form(page).getByRole("button",{name:"Cancel",exact:true}).click();await discard(page);await expect(trigger).toBeFocused();
  await expect(page.locator("tbody")).not.toContainText("Discarded fictional name");
  await trigger.click();await expect(form(page).getByLabel(fieldLabel("First name"))).toHaveValue("Demonstration");
  await form(page).getByRole("button",{name:"Cancel",exact:true}).click();await expect(form(page)).toHaveCount(0);await expect(trigger).toBeFocused();
});

test("forms: backdrop dismissal cannot silently discard dirty input",async({page})=>{
  await workspace(page);await add(page).click();await minimal(form(page));
  await page.mouse.click(5,5);await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("alertdialog").getByRole("button",{name:"Keep editing",exact:true}).click();
  await expect(form(page).getByLabel(fieldLabel("TUPAD ID"))).toHaveValue("DEMO-NEW");
  await form(page).getByRole("button",{name:"Cancel",exact:true}).click();await discard(page);
});

test("forms: assigned VIEWER has no write controls; revoked SUPER_ADMIN grants are respected",async({page})=>{
  await workspace(page,{role:"VIEWER",assignedTupad:true});await expect(page.getByRole("table")).toBeVisible();
  await expect(add(page)).toHaveCount(0);await expect(page.getByRole("button",{name:/^Edit DEMO/})).toHaveCount(0);
  await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:{role:"SUPER_ADMIN",noTupadCreate:true,noTupadUpdate:true}});
  await page.reload();await expect(page.getByRole("table")).toBeVisible();await expect(add(page)).toHaveCount(0);await expect(page.getByRole("button",{name:/^Edit DEMO/})).toHaveCount(0);
});
for(const role of ["STAFF","ENCODER"] as const)test(`forms: assigned ${role} can use permitted synthetic operations`,async({page})=>{
  await workspace(page,{role,assignedTupad:true});await add(page).click();await minimal(form(page));
  await form(page).getByRole("button",{name:"Save record",exact:true}).click();await expect(form(page)).toHaveCount(0);
  await expect(page.getByLabel("Demonstration data notice")).toContainText("25 fictional records");
});
test("forms: unassigned identity is denied before any record or form payload",async({page})=>{
  await workspace(page,{role:"STAFF"});await expect(page).toHaveURL(origin+"/access-denied");
  await expect(add(page)).toHaveCount(0);await expect(page.getByRole("table")).toHaveCount(0);
  expect(await page.content()).not.toContain("DEMO-CONTACT-003");expect(await page.content()).not.toContain('id="r03-tupad-records"');
});

for(const width of [375,768])test(`forms: responsive ${width}px layout and keyboard focus stay inside the form`,async({page})=>{
  await page.setViewportSize({width,height:800});await workspace(page);await add(page).click();const dialog=form(page);
  await expect(dialog.getByLabel(fieldLabel("TUPAD ID"))).toBeFocused();await page.keyboard.press("Tab");await expect(dialog.getByLabel(fieldLabel("First name"))).toBeFocused();
  await minimal(dialog);await dialog.getByRole("button",{name:"Save record",exact:true}).focus();await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button",{name:"Close",exact:true})).toBeFocused();await page.keyboard.press("Tab");await expect(dialog.getByLabel(fieldLabel("TUPAD ID"))).toBeFocused();
  expect(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
  const box=await dialog.boundingBox();expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.width).toBeLessThanOrEqual(width);
  await dialog.getByRole("button",{name:"Save record",exact:true}).click();await expect(dialog).toHaveCount(0);await expect(add(page)).toBeFocused();
});

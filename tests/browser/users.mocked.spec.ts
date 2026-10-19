import { test as base, expect, type Page } from "@playwright/test";
const origin="http://127.0.0.1:4318";
const test=base.extend<{offlineUsers:void}>({offlineUsers:[async({context,request},use)=>{
  expect(await(await request.get("/__r03/health")).json()).toEqual({r03SyntheticOnly:true,auth:"mocked",database:"memory",nextWireProtocol:false});
  const external:string[]=[];await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():(external.push("external request refused"),route.abort()));
  await use();expect(external).toEqual([]);
},{auto:true}]});
async function workspace(page:Page,scenario:Record<string,unknown>={},query="") {
  await page.goto("/login");if(Object.keys(scenario).length)await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:scenario});
  await page.getByLabel("Email address").fill("operator@example.invalid");await page.getByLabel("Password",{exact:true}).fill("Synthetic-only-password-123!");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();await expect(page).toHaveURL(origin+"/dashboard");await page.goto("/administration/users"+query);
}
const directory=(page:Page)=>page.getByRole("region",{name:"fictional office accounts",exact:true});
const dialog=(page:Page)=>page.getByRole("dialog");
const action=(page:Page,type="role",number="03")=>page.getByRole("button",{name:`Draft ${type==="profile"?"profile correction":type==="disable"?"disable request":"role request"} for Fictional Office Account ${number}`,exact:true});
const submit=(page:Page)=>dialog(page).getByRole("button",{name:"Review draft",exact:true});
const proposal=(changes:Record<string,unknown>={})=>({targetId:"demo-user-003",expectedVersion:1,submissionId:crypto.randomUUID(),operation:"role-draft",proposedRole:"VIEWER",...changes});
const api=(page:Page,data:unknown)=>page.request.post("/administration/users/review",{headers:{Origin:origin},data});
test("directory shows fictional roles/status/assignments with no credential or identity fields",async({page})=>{
  await workspace(page);await expect(page.getByRole("heading",{name:"User Administration",exact:true})).toBeVisible();await expect(directory(page)).toContainText("1–10 of 24 records");
  await expect(page.getByRole("complementary",{name:"User administration simulation notice"})).toContainText("No account changes");
  const data=await page.locator("#r03-users-snapshot").textContent();expect(data).not.toMatch(/00000000-|password|access_token|email|secret/);
  await expect(page.locator('input[type="password"],input[name="email"]')).toHaveCount(0);
});
test("debounced search, combined role/status filters and clear state work together",async({page})=>{
  await workspace(page);await page.getByLabel("Role",{exact:true}).selectOption("STAFF");await page.getByLabel("Account status",{exact:true}).selectOption("ACTIVE");
  await expect(directory(page)).toContainText("1–4 of 4 records");await page.getByRole("searchbox").fill("demo.operator.03");await expect(directory(page)).toContainText("1–1 of 1 records");
  await page.getByRole("searchbox").fill("nonexistent");await expect(page.getByText("No matching records",{exact:true})).toBeVisible();
  await page.getByRole("searchbox").fill("");await page.getByLabel("Role",{exact:true}).selectOption("");await page.getByLabel("Account status",{exact:true}).selectOption("");await expect(directory(page)).toContainText("1–10 of 24 records");
});
test("sorting and pagination work and record detail retains table state",async({page})=>{
  await workspace(page);await page.getByRole("button",{name:"Sort by Display name",exact:true}).click();
  await expect(page.getByRole("columnheader").filter({hasText:"Display name"})).toHaveAttribute("aria-sort","ascending");
  await page.getByRole("button",{name:"Next",exact:true}).click();await expect(directory(page)).toContainText("11–20 of 24 records");
  const trigger=page.getByRole("button",{name:"View Fictional Office Account 11",exact:true});await trigger.click();await expect(dialog(page).getByRole("heading",{name:"Fictional Office Account 11",exact:true})).toBeFocused();
  await expect(dialog(page)).toContainText("SUPER_ADMIN program scope applies");await dialog(page).getByRole("button",{name:"Back to records",exact:true}).click();await expect(trigger).toBeFocused();await expect(directory(page)).toContainText("Page 2 of 3");
  await page.getByLabel("Rows per page").selectOption("20");await expect(directory(page)).toContainText("1–20 of 24 records");
});
test("details display role, explicit program assignments, status and safe missing values",async({page})=>{
  await workspace(page);await page.getByRole("button",{name:"View Fictional Office Account 03",exact:true}).click();
  await expect(dialog(page)).toContainText("Staff");await expect(dialog(page)).toContainText("LIVELIHOOD");await expect(dialog(page)).toContainText("ACTIVE");await expect(dialog(page)).toContainText("Approved position lookup is not connected");
});
test("role proposal is server-reviewed but never applied, revised locally and lost on reload",async({page})=>{
  await workspace(page);await page.getByRole("searchbox").fill("demo.operator.03");await expect(directory(page)).toContainText("1–1 of 1 records");
  await action(page).click();await expect(dialog(page).getByLabel("Proposed role")).toHaveValue("STAFF");await dialog(page).getByLabel("Proposed role").selectOption("VIEWER");await submit(page).click();
  await expect(page.getByRole("region",{name:"Local planning drafts"})).toContainText("Proposed role: Viewer");await expect(action(page)).toBeFocused();await expect(directory(page)).toContainText("Staff");await expect(page.getByRole("searchbox")).toHaveValue("demo.operator.03");
  await action(page).click();await expect(dialog(page).getByLabel("Proposed role")).toHaveValue("VIEWER");await dialog(page).getByLabel("Proposed role").selectOption("ENCODER");await submit(page).click();
  await expect(page.getByRole("region",{name:"Local planning drafts"}).getByRole("listitem")).toHaveCount(1);await expect(page.getByRole("region",{name:"Local planning drafts"})).toContainText("Proposed role: Encoder");
  expect(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length}))).toEqual({local:0,session:0});await page.reload();await expect(page.getByText("No local drafts.",{exact:true})).toBeVisible();
});
test("profile draft validates inline and leaves directory unchanged",async({page})=>{
  await workspace(page);await action(page,"profile").click();const name=dialog(page).getByLabel(/^Proposed display name/);await expect(name).toHaveValue("Fictional Office Account 03");
  await name.fill("   ");await submit(page).click();await expect(dialog(page).getByText("Enter a display name.",{exact:true})).toBeVisible();await expect(name).toBeFocused();
  await name.fill("Fictional Corrected Account");await submit(page).click();await expect(page.getByRole("region",{name:"Local planning drafts"})).toContainText("Fictional Corrected Account");await expect(page.getByRole("button",{name:"View Fictional Office Account 03",exact:true})).toBeVisible();
});
test("status draft never disables account or revokes session; reactivation remains blocked",async({page})=>{
  await workspace(page);await action(page,"disable").click();await expect(dialog(page)).toContainText("No session is revoked");await submit(page).click();
  await expect(page.getByRole("region",{name:"Local planning drafts"})).toContainText("Proposed account status: DISABLED");await expect(page.getByRole("row").filter({hasText:"demo.operator.03"})).toContainText("ACTIVE");
  await expect(action(page,"disable","04")).toHaveCount(0);await expect(page.getByRole("row").filter({hasText:"demo.operator.04"})).toContainText("Reactivation policy pending");
});
test("SUPER_ADMIN entries and promotion targets are protected in UI and direct requests",async({page})=>{
  await workspace(page);await expect(action(page,"role","01")).toHaveCount(0);await expect(page.getByRole("row").filter({hasText:"demo.operator.01"})).toContainText("Protected account");
  expect((await api(page,proposal({targetId:"demo-user-001"}))).status()).toBe(403);expect((await api(page,proposal({proposedRole:"SUPER_ADMIN"}))).status()).toBe(400);
  await action(page).click();await expect(dialog(page).getByRole("option",{name:"Super Administrator",exact:true})).toHaveCount(0);
});
test("ambiguous creation, applying and assignment changes are disabled; checklist is read-only",async({page})=>{
  await workspace(page);for(const name of ["Create account — policy pending","Apply account changes — unavailable","Program assignment changes — policy pending"])await expect(page.getByRole("button",{name,exact:true})).toBeDisabled();
  await page.getByRole("button",{name:"Review creation requirements",exact:true}).click();await expect(dialog(page)).toContainText("Supabase Auth only");await expect(dialog(page)).toContainText("Approval required");await expect(dialog(page).getByRole("textbox")).toHaveCount(0);
});
test("ADMIN read-only view cannot access reserved review or creation checklist",async({page})=>{
  await workspace(page,{role:"ADMIN"});await expect(directory(page)).toContainText("24 records");await expect(action(page)).toHaveCount(0);await expect(page.getByRole("button",{name:"Review creation requirements",exact:true})).toHaveCount(0);
  const response=await api(page,proposal());expect(response.status()).toBe(403);expect(await response.text()).not.toMatch(/Fictional|proposedRole|demo-user/);
});
for(const role of ["STAFF","ENCODER","VIEWER"])test(`${role} does not receive directory payload or counts`,async({page})=>{
  await workspace(page,{role});await expect(page).toHaveURL(origin+"/access-denied");await expect(page.locator("#r03-users-snapshot")).toHaveCount(0);expect((await api(page,proposal())).status()).toBe(403);
});
test("revoked directory grant and newly disabled profile fail closed",async({page})=>{
  await workspace(page);await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:{noUsers:true}});expect((await api(page,proposal())).status()).toBe(403);await page.reload();await expect(page).toHaveURL(origin+"/access-denied");
  await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:{disabled:true}});expect((await api(page,proposal())).status()).toBe(403);await page.goto("/administration/users");await expect(page.locator("#r03-users-snapshot")).toHaveCount(0);
});
test("anonymous requests cannot obtain directory or review response details",async({page})=>{
  expect((await api(page,proposal())).status()).toBe(401);await page.goto("/administration/users");await expect(page).toHaveURL(/\/login\?/);await expect(page.locator("#r03-users-snapshot")).toHaveCount(0);
});
test("revoked actual role grant hides controls and denies direct review",async({page})=>{
  await workspace(page,{noUserRoleDraft:true});await expect(action(page)).toHaveCount(0);await expect(action(page,"profile")).toBeVisible();expect((await api(page,proposal())).status()).toBe(403);
});
test("forged actor, role, permissions, assignments and credential fields are rejected",async({page})=>{
  await workspace(page);for(const field of ["actorId","roleId","permissions","programs","accountStatus","password"]){const response=await api(page,proposal({[field]:"forged"}));expect(response.status()).toBe(400);expect(await response.text()).not.toMatch(/forged|demo-user|proposedRole/);}
  expect((await api(page,proposal({expectedVersion:2}))).status()).toBe(409);expect((await api(page,proposal({targetId:"demo-user-025"}))).status()).toBe(400);
});
test("duplicate clicks stage one proposal, while source directory remains unchanged",async({page})=>{
  await workspace(page);await action(page).click();await dialog(page).getByLabel("Proposed role").selectOption("VIEWER");await submit(page).dblclick();await expect(page.getByRole("region",{name:"Local planning drafts"}).getByRole("listitem")).toHaveCount(1);
});
test("dirty cancel and Escape require deliberate discard and restore trigger focus",async({page})=>{
  await workspace(page);const trigger=action(page,"profile");await trigger.focus();await page.keyboard.press("Enter");await dialog(page).getByLabel(/^Proposed display name/).fill("Fictional Dirty");await page.keyboard.press("Escape");
  const confirm=page.getByRole("alertdialog");await expect(confirm.getByRole("button",{name:"Keep editing",exact:true})).toBeFocused();await confirm.getByRole("button",{name:"Keep editing",exact:true}).click();
  await dialog(page).getByRole("button",{name:"Cancel",exact:true}).click();await confirm.getByRole("button",{name:"Discard changes",exact:true}).click();await expect(dialog(page)).toHaveCount(0);await expect(trigger).toBeFocused();await expect(page.getByText("No local drafts.",{exact:true})).toBeVisible();
});
test("unexpected server diagnostic stays hidden; retry retains proposed values",async({page})=>{
  await workspace(page);let fail=true;await page.route("**/administration/users/review",route=>fail?route.fulfill({status:503,json:{error:"SYNTHETIC_PRIVATE_ADMIN_DIAGNOSTIC"}}):route.continue());
  await action(page).click();await dialog(page).getByLabel("Proposed role").selectOption("VIEWER");await submit(page).click();await expect(dialog(page).getByRole("alert")).toContainText("The record could not be saved");await expect(dialog(page).getByLabel("Proposed role")).toHaveValue("VIEWER");await expect(page.getByText("SYNTHETIC_PRIVATE_ADMIN_DIAGNOSTIC",{exact:true})).toHaveCount(0);
  fail=false;await submit(page).click();await expect(page.getByRole("region",{name:"Local planning drafts"})).toContainText("Proposed role: Viewer");
});
test("empty/loading/error states contain no directory entries and safe retry works",async({page})=>{
  await workspace(page,{},"?empty");await expect(page.getByText("No fictional accounts",{exact:true})).toBeVisible();
  await page.goto("/administration/users?loading");await expect(page.getByRole("status",{name:"Loading fictional office accounts",exact:true})).toBeVisible();await expect(page.locator("#r03-users-snapshot")).toHaveCount(0);
  await page.goto("/administration/users?error");await expect(page.getByRole("alert")).toContainText("The directory could not be displayed");await expect(page.locator("#r03-users-snapshot")).toHaveCount(0);await page.getByRole("button",{name:"Try again",exact:true}).click();await expect(directory(page)).toContainText("24 records");
});
for(const width of [360,768,1280])test(`directory and keyboard detail/draft work at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});await workspace(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const trigger=page.getByRole("button",{name:"View Fictional Office Account 03",exact:true});await trigger.focus();await page.keyboard.press("Enter");await expect(dialog(page).getByRole("heading",{name:"Fictional Office Account 03",exact:true})).toBeFocused();await page.keyboard.press("Escape");await expect(trigger).toBeFocused();
  await action(page).click();await expect(dialog(page).getByLabel("Proposed role")).toBeFocused();expect(await dialog(page).evaluate(el=>el.getBoundingClientRect().width<=innerWidth)).toBe(true);await dialog(page).getByRole("button",{name:"Cancel",exact:true}).click();await expect(action(page)).toBeFocused();
});

import { test as base, expect, type Page } from "@playwright/test";
const origin="http://127.0.0.1:4318";
const test=base.extend<{offlineProfile:void}>({offlineProfile:[async({context,request},use)=>{
  expect(await(await request.get("/__r03/health")).json()).toEqual({r03SyntheticOnly:true,auth:"mocked",database:"memory",nextWireProtocol:false});
  const external:string[]=[];
  await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():(external.push("external request refused"),route.abort()));
  await use();expect(external).toEqual([]);
},{auto:true}]});
async function workspace(page:Page,scenario:Record<string,unknown>={},query="") {
  await page.goto("/login");if(Object.keys(scenario).length)await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:scenario});
  await page.getByLabel("Email address").fill("operator@example.invalid");await page.getByLabel("Password",{exact:true}).fill("Synthetic-only-password-123!");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();await expect(page).toHaveURL(origin+"/dashboard");await page.goto("/profile"+query);
}
const edit=(page:Page)=>page.getByRole("button",{name:"Edit demo profile",exact:true});
const dialog=(page:Page)=>page.getByRole("dialog");
const name=(page:Page)=>dialog(page).getByLabel(/^Display name/);
const save=(page:Page)=>dialog(page).getByRole("button",{name:"Save record",exact:true});
const api=(page:Page,input:unknown)=>page.request.post("/profile/preview",{headers:{Origin:origin},data:input});

test("profile separates minimized own account from explicitly fictional editing",async({page})=>{
  await workspace(page);await expect(page.getByRole("heading",{name:"My Profile",exact:true})).toBeVisible();
  const own=page.getByRole("region",{name:"Your signed-in account"});await expect(own).toContainText("ACTIVE");await expect(own).toContainText("SUPER_ADMIN");
  await expect(own).toContainText("No explicit program assignments");await expect(own).toContainText("not loaded in this preview");
  await expect(page.getByRole("region",{name:"Profile editing preview"})).toContainText("Fictional Profile Operator");
  expect(await page.locator("#r03-own-profile").textContent()).not.toMatch(/00000000-|roleId|token|password|email/);
});
test("account menu enables Profile without enabling password or preferences",async({page})=>{
  await workspace(page);await page.getByRole("button",{name:"Account menu",exact:true}).click();
  const entry=page.getByRole("menuitem",{name:"Profile",exact:true});await expect(entry).toHaveAttribute("href","/profile");
  await expect(page.getByRole("menuitem",{name:"Preferences",exact:true})).toHaveAttribute("aria-disabled","true");
  await entry.click();await expect(page.getByRole("heading",{name:"My Profile",exact:true})).toBeVisible();
});
test("name edit validates, updates only fictional preview, restores focus and resets on reload",async({page})=>{
  await workspace(page);const original=await page.locator("#r03-own-profile").textContent();await edit(page).click();
  await expect(name(page)).toHaveValue("Fictional Profile Operator");await name(page).fill("   ");await save(page).click();
  await expect(dialog(page).getByText("Enter a display name.",{exact:true})).toBeVisible();await expect(name(page)).toBeFocused();
  await name(page).fill("Fictional Revised Operator");await save(page).click();await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("status").filter({hasText:"Fictional preview updated"})).toBeVisible();await expect(edit(page)).toBeFocused();
  await expect(page.getByText("Fictional Revised Operator",{exact:true})).toBeVisible();expect(await page.locator("#r03-own-profile").textContent()).toBe(original);
  await page.reload();await expect(page.getByText("Fictional Profile Operator",{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length}))).toEqual({local:0,session:0});
});
test("role, status, username, email, assignments and position have no editable controls",async({page})=>{
  await workspace(page);await edit(page).click();expect(await dialog(page).locator("input").count()).toBe(1);
  for(const field of ["Role","Account status","Email address","Position","Canonical username","Assigned programs"])await expect(dialog(page).getByLabel(field,{exact:true})).toHaveCount(0);
  for(const field of ["id","actorId","roleId","accountStatus","email","username","positionId","programs","avatarUrl","password"])expect((await api(page,{fullName:"Fictional",[field]:"forged"})).status()).toBe(400);
});
for(const action of ["Cancel","Escape"] as const)test(`${action} protects dirty input, Keep editing preserves it and Discard restores focus`,async({page})=>{
  await workspace(page);await edit(page).click();await name(page).fill("Fictional Unsaved");
  if(action==="Escape")await page.keyboard.press("Escape");else await dialog(page).getByRole("button",{name:"Cancel",exact:true}).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();await page.getByRole("button",{name:"Keep editing",exact:true}).click();await expect(name(page)).toHaveValue("Fictional Unsaved");
  await dialog(page).getByRole("button",{name:"Cancel",exact:true}).click();await page.getByRole("button",{name:"Discard changes",exact:true}).click();await expect(dialog(page)).toHaveCount(0);await expect(edit(page)).toBeFocused();
  await edit(page).click();await expect(name(page)).toHaveValue("Fictional Profile Operator");
});
test("photo validates actual PNG bytes/decoding, stays local, revokes and clears temporary URLs",async({page})=>{
  await workspace(page);let requests=0;page.on("request",request=>{if(request.method()!=="GET")requests++;});
  const encoded=await page.evaluate(()=>{const canvas=document.createElement("canvas");canvas.width=64;canvas.height=64;const ctx=canvas.getContext("2d")!;ctx.fillStyle="#14532d";ctx.fillRect(0,0,64,64);return canvas.toDataURL("image/png").split(",")[1];});
  await page.getByLabel("Fictional photo file",{exact:true}).setInputFiles({name:"../../private-name.png",mimeType:"image/png",buffer:Buffer.from(encoded,"base64")});
  await expect(page.getByRole("status").filter({hasText:"Temporary photo preview ready"})).toBeVisible();
  const image=page.getByRole("img",{name:"Temporary fictional profile photo preview",exact:true});await expect(image).toBeVisible();await expect(image).toHaveAttribute("src",/^blob:/);
  await expect(page.getByRole("button",{name:"Choose preview photo",exact:true})).toBeFocused();
  const url=await image.getAttribute("src");await page.getByRole("button",{name:"Clear photo preview",exact:true}).click();await expect(image).toHaveCount(0);
  expect(await page.evaluate(async url=>{try{await fetch(url!);return false;}catch{return true;}},url)).toBe(true);expect(requests).toBe(0);
  await expect(page.getByText("private-name.png",{exact:false})).toHaveCount(0);
});
test("SVG, disguised, truncated and oversized images produce fixed errors and no upload",async({page})=>{
  await workspace(page);for(const file of [{name:"sample.svg",mimeType:"image/svg+xml",buffer:Buffer.from("<svg onload='alert(1)'/>")},{name:"sample.png",mimeType:"image/png",buffer:Buffer.from("SYNTHETIC_PRIVATE_PHOTO_DIAGNOSTIC")},{name:"sample.jpg",mimeType:"image/jpeg",buffer:Buffer.alloc(2*1024*1024+1)}]){
    await page.getByLabel("Fictional photo file",{exact:true}).setInputFiles(file);await expect(page.getByRole("alert")).toContainText("The photo could not be previewed.");
  }await expect(page.getByRole("img",{name:"Temporary fictional profile photo preview"})).toHaveCount(0);await expect(page.getByText("SYNTHETIC_PRIVATE_PHOTO_DIAGNOSTIC",{exact:true})).toHaveCount(0);
});
test("anonymous and disabled sessions cannot preview or receive self payload",async({page})=>{
  expect((await api(page,{fullName:"Fictional"})).status()).toBe(401);await page.goto("/profile");await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);await expect(page.locator("#r03-own-profile")).toHaveCount(0);
  await workspace(page);await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:{disabled:true}});
  expect((await api(page,{fullName:"Fictional"})).status()).toBe(403);await page.goto("/profile");await expect(page).toHaveURL(/\/login\?/);await expect(page.locator("#r03-own-profile")).toHaveCount(0);
});
test("VIEWER self access does not require user administration or any program assignment",async({page})=>{
  await workspace(page,{role:"VIEWER"});await expect(page.getByRole("region",{name:"Your signed-in account"})).toContainText("Viewer");expect((await api(page,{fullName:"Fictional Viewer"})).status()).toBe(200);
});
test("provider failures never leak diagnostic payload; retry preserves unsaved name",async({page})=>{
  await workspace(page);let fail=true;await page.route("**/profile/preview",route=>fail?route.fulfill({status:503,json:{error:"SYNTHETIC_PRIVATE_PROVIDER_DIAGNOSTIC"}}):route.continue());
  await edit(page).click();await name(page).fill("Fictional Retry");await save(page).click();await expect(dialog(page).getByRole("alert")).toContainText("The record could not be saved.");await expect(name(page)).toHaveValue("Fictional Retry");
  await expect(page.getByText("SYNTHETIC_PRIVATE_PROVIDER_DIAGNOSTIC",{exact:true})).toHaveCount(0);fail=false;await save(page).click();await expect(page.getByText("Fictional Retry",{exact:true})).toBeVisible();
});
test("password change is unavailable and never collects or submits credentials",async({page})=>{
  await workspace(page);await expect(page.getByRole("button",{name:"Change password — unavailable",exact:true})).toBeDisabled();
  expect(await page.locator('input[type="password"]').count()).toBe(0);await expect(page.getByRole("region",{name:"Account security"})).toContainText("reauthentication");
  expect((await api(page,{fullName:"Fictional",password:"Synthetic-only-not-a-real-password"})).status()).toBe(400);
});
test("loading, empty and sanitized route errors have no profile payload and recover safely",async({page})=>{
  await workspace(page,{},"?loading");await expect(page.getByRole("status")).toContainText("Loading your profile");await expect(page.locator("#r03-own-profile")).toHaveCount(0);
  await page.goto("/profile?empty");await expect(page.getByRole("heading",{name:"Profile unavailable",exact:true})).toBeVisible();await expect(edit(page)).toHaveCount(0);
  await page.goto("/profile?error");await expect(page.getByRole("alert")).toContainText("Your profile could not be displayed.");await page.getByRole("button",{name:"Try again",exact:true}).click();await expect(edit(page)).toBeVisible();
});
for(const width of [375,768,1440])test(`profile keyboard, modal focus and responsive layout at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});await workspace(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await edit(page).focus();await page.keyboard.press("Enter");await expect(name(page)).toBeFocused();
  await page.keyboard.press("Shift+Tab");expect(await dialog(page).evaluate(el=>el.contains(document.activeElement))).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.keyboard.press("Escape");await expect(edit(page)).toBeFocused();
});

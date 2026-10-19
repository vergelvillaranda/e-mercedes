import { test as base, expect, type Page } from "@playwright/test";
const origin="http://127.0.0.1:4318",href="/administration/settings";
const test=base.extend<{offlineSettings:void}>({offlineSettings:[async({context,request},use)=>{
  expect(await(await request.get("/__r03/health")).json()).toEqual({r03SyntheticOnly:true,auth:"mocked",database:"memory",nextWireProtocol:false});
  const external:string[]=[];await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():(external.push("external request refused"),route.abort()));
  await use();expect(external).toEqual([]);
},{auto:true}]});
async function login(page:Page,scenario:Record<string,unknown>={}){
  await page.goto("/login");if(Object.keys(scenario).length)await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:scenario});
  await page.getByLabel("Email address").fill("operator@example.invalid");await page.getByLabel("Password",{exact:true}).fill("Synthetic-only-password-123!");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();await expect(page).toHaveURL(origin+"/dashboard");
}
async function workspace(page:Page,scenario:Record<string,unknown>={},query=""){await login(page,scenario);await page.goto(href+query);}
const region=(page:Page,name:string)=>page.getByRole("region",{name,exact:true});
async function choose(page:Page,name:string){
  const selector=page.getByLabel("Settings category",{exact:true});
  if(await selector.isVisible())await selector.selectOption({label:name});
  else await page.getByRole("navigation",{name:"Settings categories",exact:true}).getByText(name,{exact:true}).click();
}

test("Settings organizes eight accessible categories without administrative controls or false saved state",async({page})=>{
  await workspace(page);await expect(page.getByRole("heading",{name:"Application Settings",exact:true})).toBeVisible();
  for(const name of ["Appearance","Account & Profile","Notifications","Language & Region","Accessibility","Privacy & Security","Workspace Preferences","System Information"]){await choose(page,name);await expect(region(page,name)).toBeVisible();await expect(page.locator("#settings-content > .settings-detail, #settings-content > .settings-appearance")).toHaveCount(1);}
  await expect(page.getByLabel("Settings scope notice")).toContainText("does not save preferences");
  expect(await page.locator('input[type="password"],input[name="roleId"],input[name="accountStatus"]').count()).toBe(0);await expect(page.getByRole("button",{name:/save/i})).toHaveCount(0);
});
test("dark device appearance is observed, not falsely applied through unverified dark tokens",async({page})=>{
  await page.emulateMedia({colorScheme:"dark"});await workspace(page);
  await expect(region(page,"Appearance").getByRole("status")).toContainText("Dark (not applied)");await expect(page.getByRole("button",{name:"Theme switching unavailable",exact:true})).toBeDisabled();
  expect(await page.evaluate(()=>({dark:document.documentElement.classList.contains("dark"),primary:getComputedStyle(document.documentElement).getPropertyValue("--primary").trim(),scheme:getComputedStyle(document.documentElement).colorScheme}))).toEqual({dark:false,primary:"#7e212a",scheme:"light"});
});
test("system appearance changes update readonly indication without changing the brand or persistence",async({page})=>{
  await workspace(page);await page.emulateMedia({colorScheme:"dark"});await expect(region(page,"Appearance").getByRole("status")).toContainText("Dark (not applied)");
  await page.emulateMedia({colorScheme:"light"});await expect(region(page,"Appearance").getByRole("status")).toHaveText("Device appearance preference: Light.");
  expect(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length,dark:document.documentElement.classList.contains("dark")}))).toEqual({local:0,session:0,dark:false});
});
test("English is the only offered language with no misleading translation choices",async({page})=>{
  await workspace(page,{},"?language=fil&theme=dark&role=SUPER_ADMIN");await choose(page,"Language & Region");const language=page.getByLabel("Display language",{exact:true});await expect(language).toBeDisabled();await expect(language).toHaveValue("en");await expect(language.locator("option")).toHaveCount(1);
  await expect(region(page,"Language & Region")).toContainText("English is the only implemented language");expect(await page.locator("html").getAttribute("lang")).toBe("en");
});
test("notification states cannot pretend to control email, SMS, push or delivery subscriptions",async({page})=>{
  await workspace(page);await choose(page,"Notifications");await expect(region(page,"Notifications")).toContainText("delivery are not integrated");await expect(page.getByRole("button",{name:"Notification preferences unavailable",exact:true})).toBeDisabled();
  expect(await page.getByRole("switch").count()).toBe(0);expect(await page.getByRole("checkbox").count()).toBe(0);
});
test("Preferences menu follows the allowed Settings href and leaves password changes unavailable",async({page})=>{
  await workspace(page);await page.getByRole("button",{name:"Account menu",exact:true}).click();
  const preferences=page.getByRole("menuitem",{name:"Preferences",exact:true});await expect(preferences).toHaveAttribute("href",href);await expect(page.getByRole("menuitem",{name:"Change Password",exact:true})).toHaveAttribute("aria-disabled","true");
  await preferences.click();await expect(page.getByRole("heading",{name:"Application Settings",exact:true})).toBeVisible();
});
test("account links reach guarded Profile and existing security information without collecting passwords",async({page})=>{
  await workspace(page);await choose(page,"Account & Profile");await page.getByRole("link",{name:"Open profile",exact:true}).click();await expect(page.getByRole("heading",{name:"My Profile",exact:true})).toBeVisible();
  await page.goto(href);await choose(page,"Account & Profile");await page.getByRole("link",{name:"Account security information",exact:true}).click();await expect(page).toHaveURL(origin+"/profile#account-security");
  await expect(region(page,"Account security")).toContainText("reauthentication");expect(await page.locator('input[type="password"]').count()).toBe(0);
});
test("unauthenticated Settings access redirects safely with no feature payload",async({page})=>{
  await page.goto(href+"?role=SUPER_ADMIN");await expect(page).toHaveURL(origin+"/login?next=%2Fadministration%2Fsettings");await expect(region(page,"Appearance")).toHaveCount(0);
});
for(const role of ["ADMIN","STAFF","ENCODER","VIEWER"])test(`default ${role} does not gain reserved Settings access from a personal-preference interface`,async({page})=>{
  await workspace(page,{role},"?settingsAvailable=true&permissions=settings.view");await expect(page).toHaveURL(origin+"/access-denied");await expect(region(page,"Appearance")).toHaveCount(0);
});
test("revoked SUPER_ADMIN grants and newly disabled accounts cannot render Settings",async({page})=>{
  await workspace(page);await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:{noSettings:true}});await page.reload();await expect(page).toHaveURL(origin+"/access-denied");
  await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:{disabled:true}});await page.goto(href);await expect(page).toHaveURL(/\/login\?.*reason=access/);await expect(region(page,"Appearance")).toHaveCount(0);
});
test("actual read-only Settings grant does not imply administrative mutation or program access",async({page})=>{
  await workspace(page,{role:"ADMIN",settingsViewOnly:true});await expect(region(page,"Appearance")).toBeVisible();
  await page.goto("/programs/tupad");await expect(page).toHaveURL(origin+"/access-denied");
});
test("reduced-motion preference is live and existing global CSS suppresses component transitions",async({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});await workspace(page);await choose(page,"Accessibility");await expect(region(page,"Accessibility").getByRole("status")).toContainText("On (device preference)");
  expect(await page.getByRole("button",{name:"Account menu",exact:true}).evaluate(el=>parseFloat(getComputedStyle(el).transitionDuration))).toBeLessThanOrEqual(0.001);
  await page.emulateMedia({reducedMotion:"no-preference"});await expect(region(page,"Accessibility").getByRole("status")).toContainText("Off (device preference)");
});
test("Settings sends no mutation requests and stores no personal or access-control preferences",async({page})=>{
  await workspace(page);await choose(page,"Accessibility");const posts:string[]=[];page.on("request",request=>{if(request.method()!=="GET")posts.push(new URL(request.url()).pathname);});
  await page.emulateMedia({colorScheme:"dark",reducedMotion:"reduce"});await expect(region(page,"Accessibility").getByRole("status")).toContainText("On (device preference)");
  expect(posts).toEqual([]);expect(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length}))).toEqual({local:0,session:0});
  await page.reload();await expect(page.getByLabel("Settings scope notice")).toContainText("Availability preview only");
});
test("Settings loading and safe error routes recover without displaying raw diagnostics",async({page})=>{
  await workspace(page,{},"?loading");await expect(page.getByRole("status")).toContainText("Loading settings");await expect(region(page,"Appearance")).toHaveCount(0);
  await page.goto(href+"?error");await expect(page.getByRole("alert")).toHaveText("Settings could not be displayed. Please try again.");await page.getByRole("button",{name:"Try again",exact:true}).click();await expect(region(page,"Appearance")).toBeVisible();
});
test("existing account-menu logout clears session and denies subsequent Settings access",async({page})=>{
  await workspace(page);await page.getByRole("button",{name:"Account menu",exact:true}).click();await page.getByRole("button",{name:"Sign out",exact:true}).click();await expect(page).toHaveURL(origin+"/login");
  await page.goto(href);await expect(page).toHaveURL(origin+"/login?next=%2Fadministration%2Fsettings");
});
for(const width of [375,768,1440])test(`Settings keyboard focus and original layout remain usable at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});await workspace(page);await choose(page,"Account & Profile");
  const profile=page.getByRole("link",{name:"Open profile",exact:true});await profile.focus();await expect(profile).toBeFocused();
  await page.keyboard.press("Tab");await expect(page.getByRole("link",{name:"Account security information",exact:true})).toBeFocused();
  await page.keyboard.press("Shift+Tab");await expect(profile).toBeFocused();
  expect(await profile.evaluate(el=>el.matches(":focus-visible")&&(getComputedStyle(el).outlineStyle!=="none"||getComputedStyle(el).boxShadow!=="none"))).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(await page.locator("h1").evaluate(el=>getComputedStyle(el).fontFamily)).toContain("R03Bricolage");
});

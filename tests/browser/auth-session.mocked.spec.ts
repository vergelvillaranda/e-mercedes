import { test as base, expect } from "@playwright/test";

const origin="http://127.0.0.1:4318";
const email="operator@example.invalid";
const password="Synthetic-only-password-123!";
const test=base.extend<{ isolated: void }>({isolated:[async({context,request},use)=>{
  const health=await request.get(origin+"/__r03/health");
  expect(await health.json()).toEqual({r03SyntheticOnly:true,auth:"mocked",database:"memory",nextWireProtocol:false});
  const violations:string[]=[];
  await context.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin){violations.push("External browser request blocked");return route.abort("blockedbyclient");}
    return route.continue();
  });
  await use();expect(violations).toHaveLength(0);
},{auto:true}]});
async function signIn(page:import("@playwright/test").Page){
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
}
test("mocked browser: real login component labels/visibility and stable anonymous page",async({page})=>{
  await page.goto("/login");await expect(page.getByRole("heading",{name:"Sign in to your workspace"})).toBeVisible();
  const input=page.getByLabel("Password",{exact:true});await expect(input).toHaveAttribute("type","password");
  await page.getByRole("button",{name:"Show password"}).click();await expect(input).toHaveAttribute("type","text");
  await page.getByRole("button",{name:"Hide password"}).click();await expect(input).toHaveAttribute("type","password");
  await page.reload();await expect(page).toHaveURL(origin+"/login");
});
test("mocked browser: anonymous dashboard redirect preserves safe next and no private data",async({page})=>{
  await page.goto("/dashboard");await expect(page).toHaveURL(origin+"/login?next=%2Fdashboard");
  await expect(page.getByText("Dashboard",{exact:true})).toHaveCount(0);
  await expect(page.getByText("SYNTHETIC_PRIVATE_RECORD_MUST_NOT_LEAVE_BOUNDARY")).toHaveCount(0);
});
test("mocked browser: sign-in cookie persists through reload and a new tab",async({page,context})=>{
  await page.goto("/login?next=%2Fdashboard");await signIn(page);
  await expect(page).toHaveURL(origin+"/dashboard");await expect(page.getByRole("heading",{name:"Dashboard"})).toBeVisible();
  const cookieMetadata=(await context.cookies()).filter(x=>x.name.startsWith("e-peso-auth")).map(x=>({name:x.name,path:x.path,sameSite:x.sameSite}));
  expect(cookieMetadata.length>0).toBe(true);expect(cookieMetadata.every(x=>x.path==="/"&&x.sameSite==="Lax")).toBe(true);
  await page.reload();await expect(page).toHaveURL(origin+"/dashboard");
  const tab=await context.newPage();await tab.goto(origin+"/dashboard");await expect(tab.getByRole("heading",{name:"Dashboard"})).toBeVisible();
});
test("mocked browser: invalid sign-in remains generic and does not navigate",async({page})=>{
  await page.goto("/login");await page.getByLabel("Email address").fill(email);await page.getByLabel("Password",{exact:true}).fill("Wrong-synthetic-value");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();await expect(page.getByRole("status")).toContainText("Invalid sign-in credentials.");
  await expect(page).toHaveURL(origin+"/login");await expect(page.getByText("SYNTHETIC_PRIVATE_RECORD_MUST_NOT_LEAVE_BOUNDARY")).toHaveCount(0);
});
test("mocked browser: disabled identity has no dashboard session",async({page})=>{
  await page.goto("/login");await page.request.post(origin+"/__r03/scenario",{headers:{Origin:origin},data:{disabled:true}});await signIn(page);
  await expect(page.getByRole("status")).toContainText("Application access is unavailable");await expect(page).toHaveURL(origin+"/login");
});
test("mocked browser: valid identity without dashboard grant reaches access-denied, not login loop",async({page})=>{
  await page.goto("/login");await page.request.post(origin+"/__r03/scenario",{headers:{Origin:origin},data:{role:"VIEWER",noDashboard:true}});await signIn(page);
  await expect(page).toHaveURL(origin+"/access-denied");await expect(page.getByRole("heading",{name:"Access restricted"})).toBeVisible();
  await expect(page.getByText("Dashboard",{exact:true})).toHaveCount(0);await page.reload();await expect(page).toHaveURL(origin+"/access-denied");
});
test("mocked browser: authenticated login returns to allowed protected destination",async({page})=>{
  await page.goto("/login");await signIn(page);await expect(page).toHaveURL(origin+"/dashboard");
  await page.goto("/login?next=%2Freports");await expect(page).toHaveURL(origin+"/reports");
});
test("mocked browser: malicious next cannot navigate off the local fixture",async({page})=>{
  await page.goto("/login?next="+encodeURIComponent("https://example.invalid"));await signIn(page);await expect(page).toHaveURL(origin+"/dashboard");
});
test("mocked browser: logout removes auth cookies and subsequent protected route denies",async({page,context})=>{
  await page.goto("/login");await signIn(page);await expect(page).toHaveURL(origin+"/dashboard");
  await page.getByRole("button",{name:"Sign out"}).click();await expect(page).toHaveURL(origin+"/login");
  expect((await context.cookies()).some(x=>x.name.startsWith("e-peso-auth"))).toBe(false);
  await page.goto("/dashboard");await expect(page).toHaveURL(origin+"/login?next=%2Fdashboard");
});

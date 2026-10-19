import { test as base,expect,type Page } from "@playwright/test";
const origin="http://127.0.0.1:4318";
const test=base.extend<{offlineSearch:void}>({offlineSearch:[async({context,request},use)=>{
  expect(await(await request.get("/__r03/health")).json()).toEqual({r03SyntheticOnly:true,auth:"mocked",database:"memory",nextWireProtocol:false});
  const external:string[]=[];
  await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():(external.push("external request refused"),route.abort()));
  await use();expect(external).toEqual([]);
},{auto:true}]});
async function login(page:Page,scenario:Record<string,unknown>={}){
  await page.goto("/login");if(Object.keys(scenario).length)await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:scenario});
  await page.getByLabel("Email address").fill("operator@example.invalid");await page.getByLabel("Password",{exact:true}).fill("Synthetic-only-password-123!");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();await expect(page).toHaveURL(origin+"/dashboard");
}
async function workspace(page:Page,scenario:Record<string,unknown>={},query=""){await login(page,scenario);await page.goto("/search"+query);}
const input=(page:Page)=>page.getByLabel("Search authorized demonstration records");
const results=(page:Page)=>page.getByRole("region",{name:"Authorized search results"});
const rows=(page:Page)=>results(page).getByRole("listitem");
const api=(page:Page,data:unknown)=>page.request.post("/search/query",{headers:{Origin:origin},data});

test("empty search has no result payload or network query and ten authorized filter options",async({page})=>{
  let calls=0;page.on("request",request=>{if(new URL(request.url()).pathname==="/search/query")calls++;});
  await workspace(page);await expect(page.getByRole("heading",{name:"Start a search",exact:true})).toBeVisible();
  await expect(page.getByLabel("Search demonstration notice")).toContainText("Synthetic search only");await expect(page.getByLabel("Module",{exact:true}).locator("option")).toHaveCount(11);
  expect(await page.locator("#r03-search-modules").textContent()).not.toContain("Beneficiary");expect(calls).toBe(0);
});
test("topbar Search and Ctrl+K open the guarded workspace, not a placeholder",async({page})=>{
  await workspace(page);await expect(page.getByRole("link",{name:"Open global search",exact:true})).toHaveAttribute("href","/search");
  await input(page).fill("student");await expect(rows(page)).toHaveCount(10);
  await page.keyboard.press("Control+k");await expect(input(page)).toHaveValue("student");
  await page.getByRole("heading",{name:"Global Search / Search Reports",exact:true}).click();await page.keyboard.press("Control+k");
  await expect(input(page)).toHaveValue("");await expect(page.getByRole("heading",{name:"Start a search",exact:true})).toBeVisible();
  await page.getByRole("link",{name:"Open global search",exact:true}).click();await expect(input(page)).toBeVisible();await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("cross-module results are paginated by the server and expose only safe fields",async({page})=>{
  await workspace(page);await input(page).fill("demonstration");await expect(rows(page)).toHaveCount(10);await expect(results(page)).toContainText("of 240 fictional results");
  const response=await api(page,{query:"demonstration",pageSize:50});expect(response.status()).toBe(200);const data=await response.json();expect(data.results).toHaveLength(50);
  expect([...new Set(data.results.map((row:{module:string})=>row.module))]).toEqual(["TUPAD","SPES","LIVELIHOOD"]);
  expect(JSON.stringify(data)).not.toMatch(/contact|sourceFile|birthdate|tupadId|00000000-|demo-tupad-/);
  expect(new URL(page.url()).search).toBe("");
});
test("debounce sends only the latest term, clears obsolete results and restores clear-button focus",async({page})=>{
  await workspace(page);const queries:string[]=[];page.on("request",request=>{if(new URL(request.url()).pathname==="/search/query")queries.push(request.postDataJSON().query);});
  await page.clock.install();await input(page).fill("student");await page.clock.runFor(200);expect(queries).toEqual([]);await input(page).fill("intern");
  await page.clock.runFor(299);expect(queries).toEqual([]);await page.clock.runFor(1);await expect(rows(page)).toHaveCount(10);expect(queries).toEqual(["intern"]);
  await page.getByRole("button",{name:"Clear search",exact:true}).click();await expect(input(page)).toBeFocused();await expect(results(page)).toHaveCount(0);
});
test("module filtering, Unicode normalization, pagination and size changes retain keyboard focus",async({page})=>{
  await workspace(page);await input(page).fill("  ＤＥＭＯＮＳＴＲＡＴＩＯＮ  ");await expect(rows(page)).toHaveCount(10);
  await page.getByLabel("Module",{exact:true}).selectOption("SPES");await expect(results(page)).toContainText("of 24 fictional results");await expect(rows(page).first()).toContainText("Demonstration Student 01");
  const next=page.getByRole("button",{name:"Next",exact:true});await next.focus();await page.keyboard.press("Enter");await expect(results(page)).toContainText("Page 2 of 3");await expect(next).toBeFocused();
  await page.getByLabel("Results per page").selectOption("20");await expect(rows(page)).toHaveCount(20);await expect(page.getByLabel("Results per page")).toBeFocused();await expect(results(page)).toContainText("Page 1 of 2");
  await input(page).fill("student 24");await expect(rows(page)).toHaveCount(1);await expect(results(page)).toContainText("Page 1 of 1");
});
test("result links use guarded module paths, never hidden record identifiers",async({page})=>{
  await workspace(page);await input(page).fill("student 24");const link=results(page).getByRole("link",{name:"Open SPES module for Demonstration Student 24",exact:true});
  await expect(link).toHaveAttribute("href","/programs/spes");await link.focus();await page.keyboard.press("Enter");await expect(page).toHaveURL(origin+"/programs/spes");
  await expect(page.getByRole("heading",{name:"SPES Applications",exact:true})).toBeVisible();
});
for(const role of ["ADMIN","STAFF","ENCODER","VIEWER"])test(`${role} searches only assigned SPES without other counts/options`,async({page})=>{
  await workspace(page,{role,assignedSpes:true});await expect(page.getByLabel("Module",{exact:true}).locator("option")).toHaveCount(2);
  await input(page).fill("demonstration");await expect(results(page)).toContainText("of 24 fictional results");await expect(rows(page).first()).toContainText("SPES");
  expect(await page.locator("#r03-search-modules").textContent()).not.toContain("TUPAD");
  const denied=await api(page,{query:"demonstration",module:"TUPAD"});expect(denied.status()).toBe(403);expect(await denied.text()).not.toMatch(/Beneficiary|total|results/);
});
test("unassigned and revoked SUPER_ADMIN scopes show no accessible modules or data",async({page})=>{
  await workspace(page,{role:"STAFF"});await expect(page.getByRole("heading",{name:"No accessible modules",exact:true})).toBeVisible();await expect(input(page)).toHaveCount(0);
  expect((await(await api(page,{query:"demonstration"})).json()).total).toBe(0);
  await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:{searchOnly:true}});await page.reload();await expect(page.getByRole("heading",{name:"No accessible modules",exact:true})).toBeVisible();
});
test("anonymous, disabled and missing search grants cannot receive results or metadata",async({page})=>{
  const anonymous=await api(page,{query:"demonstration"});expect(anonymous.status()).toBe(401);expect(await anonymous.text()).not.toContain("results");
  await page.goto("/search");await expect(page).toHaveURL(/\/login\?next=%2Fsearch$/);await expect(page.locator("#r03-search-modules")).toHaveCount(0);
  await login(page,{noSearch:true});await page.goto("/search");await expect(page).toHaveURL(/\/access-denied$/);expect((await api(page,{query:"demonstration"})).status()).toBe(403);
  await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:{disabled:true}});expect((await api(page,{query:"demonstration"})).status()).toBe(403);
});
test("permission revocation on a subsequent query clears prior results without redirect loops",async({page})=>{
  await workspace(page);await input(page).fill("student");await expect(rows(page)).toHaveCount(10);
  await page.request.post("/__r03/scenario",{headers:{Origin:origin},data:{noSearch:true}});await input(page).fill("student 24");
  await expect(page.getByRole("alert")).toContainText("Search access unavailable");await expect(results(page)).toHaveCount(0);await expect(page).toHaveURL(origin+"/search");
});
test("invalid input and literal malformed queries cannot execute or enumerate hidden fields",async({page})=>{
  await workspace(page);for(const query of ["<img src=x onerror=alert(1)>","' OR 1=1 --","DEMO-CONTACT","DEMO-ONLY-tupad","5700.00"]){
    await input(page).fill(query);await expect(page.getByRole("heading",{name:"No matching records",exact:true})).toBeVisible();
  }
  expect((await api(page,{query:"x",actorId:"forged"})).status()).toBe(400);expect((await api(page,{query:"x",pageSize:999})).status()).toBe(400);
  expect((await api(page,{query:"x\n"})).status()).toBe(400);
});
test("loading, unavailable and retry states never display raw provider errors",async({page})=>{
  await workspace(page);let release!:()=>void;const held=new Promise<void>(resolve=>{release=resolve;});let failed=true;
  await page.route("**/search/query",async route=>{if(failed){await held;await route.fulfill({status:503,json:{error:"SYNTHETIC_PRIVATE_PROVIDER_DETAIL"}});}else await route.continue();});
  await input(page).fill("student");await expect(page.getByLabel("Searching authorized modules")).toBeVisible();release();await expect(page.getByRole("alert")).toContainText("Search unavailable");
  await expect(page.getByText("SYNTHETIC_PRIVATE_PROVIDER_DETAIL",{exact:true})).toHaveCount(0);failed=false;await page.getByRole("button",{name:"Try again",exact:true}).click();await expect(rows(page)).toHaveCount(10);
});
test("older delayed responses cannot replace newer search results",async({page})=>{
  await workspace(page);let release!:()=>void;const held=new Promise<void>(resolve=>{release=resolve;});
  await page.route("**/search/query",async route=>{if(route.request().postDataJSON().query==="student"){await held;try{await route.continue();}catch{/* Aborted older request. */}}else await route.continue();});
  await input(page).fill("student");await expect(page.getByLabel("Searching authorized modules")).toBeVisible();await input(page).fill("intern");await expect(rows(page).first()).toContainText("Demonstration Intern");release();await expect(rows(page).first()).toContainText("Demonstration Intern");
});
test("search workspace loading/error boundaries have no module payload and retry safely",async({page})=>{
  await workspace(page,{},"?loading");await expect(page.getByLabel("Loading search workspace")).toBeVisible();await expect(page.locator("#r03-search-modules")).toHaveCount(0);
  await page.goto("/search?error");await expect(page.getByRole("alert")).toContainText("Search unavailable");await page.getByRole("button",{name:"Try again",exact:true}).click();await expect(input(page)).toBeVisible();
});
for(const width of [375,768,1440])test(`responsive search and keyboard navigation at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});await workspace(page);await input(page).focus();await page.keyboard.type("student");await expect(rows(page)).toHaveCount(10);await expect(input(page)).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.keyboard.press("Tab");await expect(page.getByRole("button",{name:"Clear search",exact:true})).toBeFocused();
});

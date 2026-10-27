import assert from "node:assert/strict";
import { expect, type Page } from "@playwright/test";

/** Actual Next client transitions; synthetic identities, no Supabase or SQL. */
export async function runNavigationAcceptance(page:Page,origin:string,report:(name:string,run:()=>Promise<void>)=>Promise<void>){
  let documents=0;
  const count=(request:import("@playwright/test").Request)=>{if(request.isNavigationRequest()&&request.frame()===page.mainFrame()&&request.resourceType()==="document")documents++;};
  page.on("request",count);
  const visit=async()=>{await page.setViewportSize({width:1440,height:900});await page.goto(origin+"/navigation-preview");await expect(page.getByRole("heading",{name:"Synthetic navigation source",exact:true})).toBeVisible();await page.evaluate(()=>Reflect.set(window,"__navigationProbe",true));documents=0;};
  const scenario=async(name:string,run:()=>Promise<void>)=>{let failed=false;await report(name,async()=>{try{await run();}catch(error){failed=true;process.stdout.write(JSON.stringify({syntheticNavigationAssertion:error instanceof Error?error.message.slice(0,1200):"Synthetic assertion failed"})+"\n");throw error;}});if(failed)throw new Error("DEPENDENT_NAVIGATION_CHECKS_STOPPED");};
  try{
    await scenario("topbar search uses client navigation without a document reload",async()=>{
      await visit();await page.getByRole("link",{name:"Open global search",exact:true}).click();await expect(page).toHaveURL(origin+"/search");await expect(page.getByRole("heading",{name:"Global Search / Search Reports",exact:true})).toBeVisible();
      assert.equal(documents,0);assert.equal(await page.evaluate(()=>Reflect.get(window,"__navigationProbe")),true);
      process.stdout.write(JSON.stringify({navigationMeasurement:{searchDocumentNavigations:documents,documentStateRetained:true},authentication:"mocked",hostedAccess:false})+"\n");
    });
    await scenario("global search keyboard shortcut retains client navigation and input exclusions",async()=>{
      await visit();await page.keyboard.press("Control+k");await expect(page).toHaveURL(origin+"/search");assert.equal(documents,0);
      const search=page.getByRole("searchbox");await search.fill("Fictional");await page.keyboard.press("Control+k");await expect(search).toHaveValue("Fictional");
    });
    await scenario("sibling navigation preserves the shell and collapsed sidebar",async()=>{
      await visit();await page.getByRole("button",{name:"Collapse application sidebar",exact:true}).click();await expect(page.locator(".desktop-sidebar")).toHaveCSS("width","76px");
      const branch=page.locator(".desktop-sidebar").getByRole("button",{name:"TUPAD Management",exact:true});await branch.click();await branch.evaluate(node=>node.setAttribute("data-branch-probe","retained"));
      await page.locator(".desktop-sidebar").evaluate(node=>node.setAttribute("data-navigation-probe","retained"));await page.getByRole("link",{name:"Open synthetic destination",exact:true}).click();await expect(page.getByRole("heading",{name:"Synthetic navigation destination",exact:true})).toBeVisible();
      await expect(page.locator(".desktop-sidebar")).toHaveAttribute("data-navigation-probe","retained");await expect(page.locator(".desktop-sidebar")).toHaveCSS("width","76px");assert.equal(documents,0);await expect(page.locator("#workspace-content")).toBeFocused();
      await expect(branch).toHaveAttribute("data-branch-probe","retained");await expect(branch).toHaveAttribute("aria-expanded","true");
      await page.goBack();await expect(page.getByRole("heading",{name:"Synthetic navigation source",exact:true})).toBeVisible();assert.equal(documents,0);
    });
    await scenario("an unprefetched slow transition has pending feedback without layout shift",async()=>{
      await visit();let release!:()=>void;const held=new Promise<void>(resolve=>{release=resolve;});
      const target=page.getByRole("link",{name:/^Open unprefetched destination/});const before=await target.boundingBox();
      await page.route(url=>url.pathname==="/navigation-preview/blocked"&&url.searchParams.has("_rsc"),async route=>{await held;await route.continue();});
      try{await target.click();await expect(target.locator('[data-navigation-pending="true"]')).toBeVisible();await expect(target.getByRole("status")).toHaveText("Opening page…");
        const after=await target.boundingBox();assert.ok(before&&after&&Math.abs(before.width-after.width)<1&&Math.abs(before.height-after.height)<1);release();await expect(page.getByRole("heading",{name:"Synthetic navigation destination",exact:true})).toBeVisible();assert.equal(documents,0);
      }finally{release();await page.unrouteAll({behavior:"wait"});}
    });
    await scenario("server-only loading fallback streams while destination content is pending",async()=>{
      await page.context().addCookies([{name:"navigation-test-delay",value:"bounded",url:origin}]);await visit();
      await page.getByRole("link",{name:"Open synthetic destination",exact:true}).click();await expect(page.getByRole("status",{name:"Opening workspace",exact:true})).toBeVisible();
      await expect(page.getByRole("heading",{name:"Synthetic navigation destination",exact:true})).toBeVisible();assert.equal(documents,0);
      await page.context().clearCookies({name:"navigation-test-delay"});
    });
  }finally{page.off("request",count);}
}

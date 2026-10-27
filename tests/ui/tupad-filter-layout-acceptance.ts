import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { personalStep, programStep, finalConfirmation, requiredLabel } from "./tupad-form-helpers";

/** Actual compiled directory; fictional input, mocked identity, blocked egress. */
export async function runTupadFilterLayoutAcceptance(page:Page,origin:string,report:(name:string,run:()=>Promise<void>)=>Promise<void>){
  const scenario=async(name:string,run:()=>Promise<void>)=>{let failed=false;await report(name,async()=>{try{await run();}catch(error){failed=true;process.stdout.write(JSON.stringify({syntheticFilterAssertion:error instanceof Error?error.message.slice(0,1600):"Assertion failed"})+"\n");throw error;}});if(failed)throw new Error("DEPENDENT_FILTER_CHECKS_STOPPED");};
  await page.context().addCookies([{name:"tupad-preview-scope",value:"full",url:origin}]);
  const directory=()=>page.getByRole("region",{name:"TUPAD applicants temporary records",exact:true});
  const widths=[320,375,390,430,640,768,1024,1280,1440,1920];
  for(const width of widths)await scenario(`directory search and all four filters fit without overlap at ${width}px`,async()=>{
    await page.setViewportSize({width,height:1000});await page.goto(origin+"/programs/tupad/applicants");
    const region=directory(),toggle=region.getByRole("button",{name:/^Filters/});
    if(width<640){await expect(region.getByLabel("Batch",{exact:true})).toBeHidden();await toggle.click();await expect(toggle).toHaveAttribute("aria-expanded","true");}
    for(const label of ["Application decision","Year","Batch","Workflow status"])await expect(region.getByLabel(label,{exact:true})).toBeVisible();
    const geometry=await region.evaluate(node=>{
      const search=node.querySelector<HTMLInputElement>('input[type="search"]')!,grid=node.querySelector<HTMLElement>(".records-directory-filters")!,rect=grid.getBoundingClientRect();
      return {pageOverflow:document.documentElement.scrollWidth>innerWidth,searchBottom:search.getBoundingClientRect().bottom,gridTop:rect.top,gridWidth:rect.width,
        columns:getComputedStyle(grid).gridTemplateColumns.split(" ").length,
        controls:Array.from(grid.querySelectorAll("select")).map(select=>({label:select.labels?.[0]?.textContent,rect:{x:select.getBoundingClientRect().x,y:select.getBoundingClientRect().y,width:select.getBoundingClientRect().width,height:select.getBoundingClientRect().height},labelBottom:select.labels?.[0]?.getBoundingClientRect().bottom??0,paddingRight:parseFloat(getComputedStyle(select).paddingRight),fontSize:parseFloat(getComputedStyle(select).fontSize)}))};
    });
    assert.equal(geometry.pageOverflow,false);assert.ok(geometry.searchBottom+12<=geometry.gridTop);
    assert.equal(geometry.columns,geometry.gridWidth>=1024?4:geometry.gridWidth>=512?2:1);
    for(const control of geometry.controls){assert.ok(control.rect.height>=44&&control.rect.width>=200);assert.ok(control.labelBottom+5<=control.rect.y);assert.ok(control.paddingRight>=40);if(width<640)assert.ok(control.fontSize>=16);}
    for(let i=0;i<geometry.controls.length;i++)for(let j=i+1;j<geometry.controls.length;j++){
      const a=geometry.controls[i].rect,b=geometry.controls[j].rect;
      assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);
    }
    await expect(region.getByLabel("Application decision",{exact:true}).locator('option:checked')).toHaveText("All decisions");
    if(width===390||width===1440||width===1920){mkdirSync(".r03-artifacts/tupad-filter-layout",{recursive:true});const toolbar=region.locator(".records-toolbar");await toolbar.evaluate(node=>node.scrollIntoView({block:"center",behavior:"instant"}));await toolbar.screenshot({path:`.r03-artifacts/tupad-filter-layout/toolbar-${width}-synthetic.png`,animations:"disabled"});}
  });
  await scenario("filter controls retain native keyboard behavior, labels and safe empty results",async()=>{
    await page.setViewportSize({width:1440,height:1000});await page.goto(origin+"/programs/tupad/applicants");const region=directory();
    await page.getByRole("button",{name:"Add Participant",exact:true}).click();await personalStep(page,"Fictional Filter","Example");await programStep(page);await page.getByRole("dialog").getByLabel(requiredLabel("TUPAD ID")).fill("SYNTHETIC-FILTER-LAYOUT");await finalConfirmation(page);await page.getByRole("button",{name:"Create temporary record",exact:true}).click();
    const search=region.getByRole("searchbox");await search.fill("Fictional Filter");await expect(region.getByText("Updating results…",{exact:true})).toHaveCount(0);await expect(region.getByRole("table")).toContainText("Fictional Filter Example");
    await search.focus();await page.keyboard.press("Tab");await expect(region.getByRole("button",{name:"Clear search",exact:true})).toBeFocused();await page.keyboard.press("Tab");
    const decision=region.getByLabel("Application decision",{exact:true});await expect(decision).toBeFocused();await expect(decision).toHaveCSS("outline-style","solid");
    await decision.selectOption("Not Approved");await expect(region.getByRole("heading",{name:"No matching records",exact:true})).toBeVisible();
    await region.getByRole("button",{name:"Clear Filters",exact:true}).click();await expect(search).toHaveValue("");await expect(decision).toHaveValue("");await expect(region.getByRole("table")).toContainText("Fictional Filter Example");
    await region.getByLabel("Batch",{exact:true}).selectOption("a0240000-0000-4000-8000-000000000001");await expect(region.getByLabel("Batch",{exact:true})).toHaveAttribute("title","2024 — DOLE Historical Records");
  });
  await scenario("sidebar resize and zoom-equivalent viewport reflow keep filters usable",async()=>{
    await page.goto(origin+"/programs/tupad/applicants");await page.setViewportSize({width:1440,height:1000});
    await page.getByRole("button",{name:"Collapse application sidebar",exact:true}).click();await expect(page.locator(".desktop-sidebar")).toHaveCSS("width","76px");
    await expect(directory().getByLabel("Batch",{exact:true})).toBeVisible();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    // A narrower CSS viewport exercises reflow at the equivalent of desktop
    // zoom, without using deviceScaleFactor as a false browser-zoom surrogate.
    await page.setViewportSize({width:720,height:900});await expect(directory().getByLabel("Batch",{exact:true})).toBeVisible();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.emulateMedia({colorScheme:"dark",reducedMotion:"reduce"});await page.evaluate(()=>document.documentElement.classList.add("dark"));
    await expect(directory().getByLabel("Application decision",{exact:true})).toBeVisible();
    await page.evaluate(()=>document.documentElement.classList.remove("dark"));await page.emulateMedia({colorScheme:"light",reducedMotion:"no-preference"});
  });
}

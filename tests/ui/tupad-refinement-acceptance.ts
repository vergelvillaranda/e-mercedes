import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";
import { personalStep, programStep, finalConfirmation } from "./tupad-form-helpers";

/** Compiled actual presentation; synthetic inputs, mocked identity, blocked
 * external services, no database. Artifacts contain fictional records only. */
export async function runTupadRefinementAcceptance(page:Page,origin:string,scenario:(name:string,run:()=>Promise<void>)=>Promise<void>){
  const artifact=".r03-artifacts/tupad-refinement";
  const label=(value:string)=>new RegExp("^"+value+"\\s*\\(required\\)$");
  const region=()=>page.getByRole("region",{name:"TUPAD beneficiaries temporary records",exact:true});
  const add=async(index:number,applicant=false)=>{
    await page.getByRole("button",{name:applicant?"Add Applicant":"Add Beneficiary",exact:true}).click();
    const dialog=page.getByRole("dialog");
    await personalStep(page,"Fictional "+String(index).padStart(2,"0"),"Directory Example");
    await programStep(page);await dialog.getByLabel(label("TUPAD ID")).fill("SYNTHETIC-DIRECTORY-"+index);
    if(index===3){await dialog.getByLabel(label("Program year")).selectOption("2024");await dialog.getByLabel(label("Administrative batch / group")).selectOption(TUPAD_SOURCE_BATCHES[2].id);}
    await finalConfirmation(page);
    await page.getByRole("alertdialog").getByRole("button",{name:"Create temporary record",exact:true}).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  };
  const screenshot=async(name:string)=>{
    const cells=await page.getByRole("table").locator("tbody tr td:first-child").allTextContents();
    assert.ok(cells.length>0&&cells.every(text=>text.startsWith("Fictional")));
    await expect(page.getByLabel("Temporary TUPAD workspace notice")).toContainText("Hosted persistence disabled");
    // A full-page capture must start at the top so the sticky application
    // header does not obscure the title after focus/scroll-into-view checks.
    await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
    mkdirSync(artifact,{recursive:true});await page.screenshot({path:artifact+"/"+name+".png",fullPage:true,animations:"disabled"});
  };
  await scenario("refined TUPAD header, truthful summary and empty directory",async()=>{
    await page.setViewportSize({width:1440,height:1000});await page.context().addCookies([{name:"tupad-preview-scope",value:"full",url:origin}]);await page.goto(origin+"/programs/tupad/beneficiaries");
    await expect(page.locator(".tupad-management").getByRole("navigation",{name:"Page location",exact:true})).toContainText("TUPAD Management");
    await expect(page.getByRole("heading",{name:"No temporary beneficiaries",exact:true})).toBeVisible();
    const summary=page.getByRole("region",{name:"Temporary workspace summary",exact:true});
    await expect(summary).toContainText("Temporary beneficiaries");await expect(summary.locator("p.font-heading")).toHaveText(["0","0","0","0"]);
    for(let index=1;index<=12;index++)await add(index);
    await expect(summary.locator("p.font-heading")).toHaveText(["12","2","2","0"]);
    await expect(region()).toContainText("1–10 of 12 records");
  });
  await scenario("refined directory preserves search, batch/year/status filtering and clear controls",async()=>{
    await region().getByRole("searchbox").fill("Fictional 03");await region().getByLabel("Year",{exact:true}).selectOption("2024");await region().getByLabel("Batch",{exact:true}).selectOption(TUPAD_SOURCE_BATCHES[2].id);
    await expect(region()).toContainText("1–1 of 1 records");
    await region().getByLabel("Workflow status",{exact:true}).selectOption("Released");await expect(region().getByRole("heading",{name:"No matching records",exact:true})).toBeVisible();
    await region().getByRole("button",{name:"Clear Filters",exact:true}).click();await expect(region().getByRole("searchbox")).toHaveValue("");await expect(region()).toContainText("1–10 of 12 records");
    await expect(region().getByLabel("Year",{exact:true})).toHaveValue("");
  });
  await scenario("refined directory sorting and pagination use the existing table model",async()=>{
    await region().getByRole("button",{name:"Sort by Beneficiary",exact:true}).click();await region().getByRole("button",{name:"Sort by Beneficiary",exact:true}).click();
    await expect(page.getByRole("table").locator("tbody tr").first()).toContainText("Fictional 12 Directory Example");
    await region().getByRole("button",{name:"Next",exact:true}).click();await expect(region()).toContainText("11–12 of 12 records");await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(2);
    await region().getByRole("button",{name:"Previous",exact:true}).click();
  });
  await scenario("refined drawer supports keyboard, missing values, action menu and focus restoration",async()=>{
    const trigger=page.getByRole("button",{name:"View Fictional 12 Directory Example",exact:true});await trigger.focus();await page.keyboard.press("Enter");
    const drawer=page.getByRole("dialog");await expect(drawer.getByRole("heading",{name:"TUPAD record details",exact:true})).toBeFocused();
    for(const title of ["Personal Information","Address","TUPAD Participation","Batch Information","Work and Payment Details","Source Provenance","Review Warnings"])await expect(drawer.getByRole("heading",{name:title,exact:true})).toBeVisible();
    await expect(drawer.locator("dl div").filter({has:page.locator("dt",{hasText:/^Payment status$/})}).locator("dd")).toHaveText("Not provided");
    await expect.poll(async()=>{const box=await drawer.boundingBox();return box?Math.abs(box.x+box.width-1440):Infinity;}).toBeLessThan(2);
    await page.keyboard.press("Escape");await expect(trigger).toBeFocused();
    const menu=page.getByRole("button",{name:"Record actions for Fictional 12 Directory Example",exact:true});await menu.click();await page.getByRole("menuitem",{name:"View details",exact:true}).click();await expect(drawer).toBeVisible();await page.keyboard.press("Escape");await expect(menu).toBeFocused();
  });
  for(const width of [320,375,390,430,768,1024,1280,1440])await scenario(`refined TUPAD directory and drawer fit ${width}px without page overflow`,async()=>{
    await page.setViewportSize({width,height:1000});await expect(page.getByRole("heading",{name:"TUPAD Beneficiaries",exact:true})).toBeVisible();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const filters=region().getByRole("button",{name:/^Filters/});
    if(width<640){await filters.click();await expect(region().getByLabel("Batch",{exact:true})).toBeVisible();await filters.click();await expect(region().getByLabel("Batch",{exact:true})).toBeHidden();}
    if(width===1440||width===390)await screenshot(width===1440?"beneficiaries-desktop":"beneficiaries-mobile");
    const trigger=page.getByRole("button",{name:"View Fictional 12 Directory Example",exact:true});await trigger.click();
    const drawer=page.getByRole("dialog");await expect.poll(async()=>{const box=await drawer.boundingBox();return Boolean(box&&box.width<=width&&box.x>=-1&&Math.abs(box.x+box.width-width)<2);}).toBe(true);
    if(width===1440||width===390){mkdirSync(artifact,{recursive:true});await page.screenshot({path:artifact+`/details-${width}.png`,animations:"disabled"});}
    await page.keyboard.press("Escape");await expect(trigger).toBeFocused();
    await page.getByRole("button",{name:"Add Beneficiary",exact:true}).click();await expect(page.getByRole("dialog").getByRole("heading",{name:"Personal Information",exact:true})).toBeVisible();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(width===1440||width===390)await page.screenshot({path:artifact+`/add-form-${width}.png`,animations:"disabled"});
    await personalStep(page);await programStep(page);await expect(page.getByRole("dialog").getByRole("group",{name:"Year and Batch",exact:true})).toBeVisible();
    await page.keyboard.press("Escape");await page.getByRole("button",{name:"Discard changes",exact:true}).click();
  });
  await scenario("refined Applicants shares styling but not beneficiary workflow assumptions",async()=>{
    await page.getByRole("navigation",{name:"TUPAD management views"}).getByRole("link",{name:"Applicants",exact:true}).click();await add(20,true);
    await expect(page.getByRole("table")).toContainText("Manual entry");await expect(page.getByRole("table")).not.toContainText("Didn't Work");
    await screenshot("applicants-desktop");await page.setViewportSize({width:390,height:1000});await screenshot("applicants-mobile");
    await page.getByRole("button",{name:"Add Applicant",exact:true}).click();await personalStep(page);await page.getByRole("dialog").getByRole("button",{name:"Continue",exact:true}).click();await expect(page.getByRole("dialog").getByRole("group",{name:"Contact and Address",exact:true})).toBeVisible();await page.keyboard.press("Escape");await page.getByRole("button",{name:"Discard changes",exact:true}).click();
  });
  await scenario("refined controls respect reduced motion and clear feedback remains temporary",async()=>{
    await page.emulateMedia({reducedMotion:"reduce"});await expect(page.getByRole("status").filter({hasText:"Applicant added to temporary memory only"})).toBeVisible();
    await page.getByRole("button",{name:"View Fictional 20 Directory Example",exact:true}).click();
    assert.ok(await page.getByRole("dialog").evaluate(node=>parseFloat(getComputedStyle(node).transitionDuration)<=0.001));await page.keyboard.press("Escape");await page.emulateMedia({reducedMotion:"no-preference"});
  });
}

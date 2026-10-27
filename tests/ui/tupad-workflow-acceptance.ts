import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { personalStep, programStep, finalConfirmation, entryDrawer, requiredLabel } from "./tupad-form-helpers";

/** Compiled UI only: synthetic identity, blocked egress, no SQL or Supabase. */
export async function runTupadWorkflowAcceptance(page:Page,origin:string,report:(name:string,run:()=>Promise<void>)=>Promise<void>){
  const scenario=async(name:string,run:()=>Promise<void>)=>{let failed=false;await report(name,async()=>{try{await run();}catch(error){failed=true;process.stdout.write(JSON.stringify({syntheticWorkflowAssertion:error instanceof Error?error.message.slice(0,1800):"Assertion failed"})+"\n");throw error;}});if(failed)throw new Error("DEPENDENT_WORKFLOW_CHECKS_STOPPED");};
  const navigate=async(view:string)=>page.getByRole("navigation",{name:"TUPAD management views"}).getByRole("link",{name:view,exact:true}).click();
  const openDetails=async()=>{await page.getByRole("button",{name:"View Fictional Workflow Participant",exact:true}).click();await expect(page.getByRole("dialog")).toBeVisible();};
  const action=async(label:string)=>{await page.getByRole("dialog").getByRole("button",{name:label,exact:true}).click();await expect(page.getByRole("alertdialog",{name:label,exact:true})).toBeVisible();};
  let posts=0;const count=(request:import("@playwright/test").Request)=>{if(request.method()!=="GET")posts++;};page.on("request",count);
  try{
    await page.setViewportSize({width:1440,height:1000});await page.context().addCookies([{name:"tupad-preview-scope",value:"full",url:origin}]);
    await scenario("Beneficiaries has no direct registration action; Applicants has only Add Participant",async()=>{
      await page.goto(origin+"/programs/tupad");await expect(page).toHaveURL(origin+"/programs/tupad/beneficiaries");await expect(page.getByRole("button",{name:/Add (Participant|Beneficiary|Applicant)/})).toHaveCount(0);
      await navigate("Applicants");await expect(page.getByRole("button",{name:"Add Participant",exact:true})).toBeVisible();await expect(page.getByRole("button",{name:/Add (Beneficiary|Applicant)/})).toHaveCount(0);
    });
    await scenario("registration opens existing drawer and creates only Pending Review applicants",async()=>{
      await page.getByRole("button",{name:"Add Participant",exact:true}).click();await personalStep(page,"Fictional Workflow","Participant");await programStep(page);
      await entryDrawer(page).getByLabel(requiredLabel("TUPAD ID")).fill("SYNTHETIC-WORKFLOW");await finalConfirmation(page);await page.getByRole("alertdialog").getByRole("button",{name:"Create temporary record",exact:true}).click();
      await expect(page.getByRole("table")).toContainText("Pending Review");await expect(page.getByRole("button",{name:"Add Participant",exact:true})).toBeFocused();
    });
    await scenario("approval confirmation can be cancelled without mutation",async()=>{
      await openDetails();await action("Approve for TUPAD");await expect(page.getByRole("alertdialog")).toContainText("does not mean work completed or payment released");await page.getByRole("alertdialog").getByRole("button",{name:"Cancel",exact:true}).click();await expect(page.getByRole("table")).toContainText("Pending Review");
    });
    await scenario("approval preserves filters, moves one participation and does not imply payroll release",async()=>{
      const region=page.getByRole("region",{name:"TUPAD applicants temporary records",exact:true});await region.getByRole("searchbox").fill("Workflow");await region.getByLabel("Year",{exact:true}).selectOption("2026");
      await expect(region.getByText("Updating results…",{exact:true})).toHaveCount(0);
      await openDetails();await action("Approve for TUPAD");await page.getByRole("alertdialog").getByRole("button",{name:"Confirm Approve for TUPAD",exact:true}).click();
      await expect(region.getByRole("searchbox")).toHaveValue("Workflow");await expect(region.getByLabel("Year",{exact:true})).toHaveValue("2026");await expect(region.getByRole("table").locator("tbody tr")).toHaveCount(0);
      await navigate("Beneficiaries");await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(1);await openDetails();
      const detail=page.getByRole("dialog");await expect(detail).toContainText("Application Decision History");
      for(const [label,value]of [["Original record classification","Applicants"],["Application decision","Approved"],["Workflow status","Pending"],["Payment status","Not provided"],["Source file","Not provided"]])await expect(detail.locator("dl div").filter({has:page.locator("dt",{hasText:new RegExp("^"+label+"$")})}).locator("dd")).toHaveText(value);
    });
    await scenario("reopening requires a reason, preserves earlier approval and returns to Applicants",async()=>{
      await action("Reopen Application");const modal=page.getByRole("alertdialog");await expect(modal.getByRole("button",{name:"Cancel",exact:true})).toBeFocused();
      await modal.getByRole("button",{name:"Confirm Reopen Application",exact:true}).click();await expect(modal.getByLabel(/^Decision reason/)).toBeFocused();await expect(modal).toContainText("Provide a valid reason");await modal.getByLabel(/^Decision reason/).fill("Fictional reconsideration requested");await modal.getByRole("button",{name:"Confirm Reopen Application",exact:true}).click();
      await expect(page.getByRole("heading",{name:"TUPAD Beneficiaries",exact:true})).toBeFocused();await navigate("Applicants");await expect(page.getByRole("table")).toContainText("Pending Review");await openDetails();await expect(page.getByRole("dialog")).toContainText("Approved → Pending Review");
    });
    await scenario("Not Approved stays Applicants with a reason and reconsideration history",async()=>{
      await action("Mark Not Approved");const modal=page.getByRole("alertdialog");await modal.getByRole("button",{name:"Confirm Mark Not Approved",exact:true}).click();await expect(modal.getByLabel(/^Decision reason/)).toHaveAttribute("aria-invalid","true");await modal.getByLabel(/^Decision reason/).fill("Fictional documentation requires review");await modal.getByRole("button",{name:"Confirm Mark Not Approved",exact:true}).click();
      await expect(page.getByRole("table")).toContainText("Not Approved");await expect(page.getByRole("table")).not.toContainText(/Blacklisted|Disqualified|Didn't Work/);await openDetails();await expect(page.getByRole("dialog")).toContainText("Fictional documentation requires review");await expect(page.getByRole("button",{name:"Approve for TUPAD",exact:true})).toHaveCount(0);await page.keyboard.press("Escape");
    });
    for(const width of [320,390,768])await scenario(`decision details and confirmation remain keyboard accessible at ${width}px`,async()=>{
      await page.setViewportSize({width,height:850});await openDetails();await action("Reopen Application");const modal=page.getByRole("alertdialog");
      await modal.getByLabel(/^Decision reason/).focus();await page.keyboard.press("Tab");assert.ok(await modal.evaluate(node=>node.contains(document.activeElement)));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await modal.getByRole("button",{name:"Cancel",exact:true}).click();await expect(page.getByRole("alertdialog")).toHaveCount(0);await expect(page.getByRole("table")).toContainText("Not Approved");
    });
    await page.setViewportSize({width:1440,height:1000});
    for(const [scope,create] of [["manager",true],["reviewer",false],["reopener",false],["staff",false],["admin",true],["encoder",false],["readonly",false]] as const)await scenario(`mocked ${scope} cannot gain unrelated registration/decision rights`,async()=>{
      await page.context().addCookies([{name:"tupad-preview-scope",value:scope,url:origin}]);await page.goto(origin+"/programs/tupad/applicants");await expect(page.getByRole("button",{name:"Add Participant",exact:true})).toHaveCount(create?1:0);await expect(page.getByRole("button",{name:/Approve for TUPAD|Reopen Application/})).toHaveCount(0);
    });
    await scenario("responsive registration uses approved labels with no upload, POST or durable storage",async()=>{
      await page.context().addCookies([{name:"tupad-preview-scope",value:"full",url:origin}]);await page.goto(origin+"/programs/tupad/applicants");await page.setViewportSize({width:390,height:850});await page.getByRole("button",{name:"Add Participant",exact:true}).click();await personalStep(page);await programStep(page);await expect(entryDrawer(page).getByRole("heading",{name:"TUPAD Application and Batch",exact:true})).toBeFocused();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      mkdirSync(".r03-artifacts/tupad-workflow",{recursive:true});await page.screenshot({path:".r03-artifacts/tupad-workflow/participant-mobile-synthetic.png",animations:"disabled"});
      await page.keyboard.press("Escape");await page.getByRole("button",{name:"Discard changes",exact:true}).click();await expect(page.getByRole("button",{name:"Add Participant",exact:true})).toBeFocused();await expect(page.locator('input[type="file"]')).toHaveCount(0);assert.equal(posts,0);assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
    });
  }finally{page.off("request",count);await page.context().clearCookies({name:"tupad-preview-scope"});}
}

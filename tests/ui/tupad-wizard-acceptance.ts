import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { TUPAD_SOURCE_BATCHES } from "../../src/features/tupad/management/model";
import { entryDrawer, personalStep, programStep, requiredLabel } from "./tupad-form-helpers";

/** Actual compiled UI, synthetic data only. Authentication is mocked; the
 * existing runner refuses external egress and carries no database credentials. */
export async function runTupadWizardAcceptance(page:Page,origin:string,scenario:(name:string,run:()=>Promise<void>)=>Promise<void>){
  const artifact=".r03-artifacts/tupad-form-wizard";
  const report=scenario;
  scenario=async(name,run)=>{let failed=false;await report(name,async()=>{try{await run();}catch(error){failed=true;process.stdout.write(JSON.stringify({syntheticWizardAssertion:error instanceof Error?error.message.slice(0,1600):"Synthetic assertion failed"})+"\n");mkdirSync(artifact,{recursive:true});await page.screenshot({path:artifact+"/failure-synthetic.png",animations:"disabled"}).catch(()=>{});throw error;}});if(failed)throw new Error("DEPENDENT_WIZARD_CHECKS_STOPPED");};
  const open=async()=>{await page.getByRole("button",{name:"Add Participant",exact:true}).click();};
  const visit=async(category="applicants")=>{await page.context().addCookies([{name:"tupad-preview-scope",value:"full",url:origin}]);await page.goto(origin+"/programs/tupad/"+category);};
  const review=async()=>{await entryDrawer(page).getByRole("button",{name:"Continue to review",exact:true}).click();await expect(entryDrawer(page).getByRole("heading",{name:"Review and Confirm",exact:true})).toBeVisible();};
  const discard=async()=>{await page.keyboard.press("Escape");await page.getByRole("alertdialog").getByRole("button",{name:"Discard changes",exact:true}).click();await expect(entryDrawer(page)).toHaveCount(0);};
  const capture=async(name:string)=>{
    assert.equal(new URL(page.url()).origin,origin);await expect(entryDrawer(page)).toContainText("Hosted persistence is disabled");
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await page.evaluate(()=>document.fonts.ready);
    await expect.poll(()=>entryDrawer(page).evaluate(node=>node.getAnimations({subtree:true}).filter(animation=>animation.playState==="running").length)).toBe(0);
    await entryDrawer(page).locator(".record-wizard-body").evaluate(node=>node.scrollTo({top:0,behavior:"instant"}));
    mkdirSync(artifact,{recursive:true});await page.screenshot({path:artifact+"/"+name+".png",animations:"disabled"});
  };
  await scenario("wizard opens spacious desktop step one with gated progress and safe empty values",async()=>{
    await page.setViewportSize({width:1440,height:1000});await visit();await open();
    const drawer=entryDrawer(page);await expect(drawer.getByRole("heading",{name:"Add Participant",exact:true})).toBeFocused();
    await expect(drawer.getByRole("button",{name:"Step 4: Review and Confirm",exact:true})).toBeDisabled();
    const box=await drawer.boundingBox();assert.ok(box&&box.width>=600&&box.width<=760);
    await capture("beneficiary-desktop-step-1");
  });
  await scenario("wizard validates personal fields before Continue and provides an actionable error summary",async()=>{
    const drawer=entryDrawer(page);await drawer.getByRole("button",{name:"Continue",exact:true}).click();
    await expect(drawer.getByLabel(requiredLabel("First name"))).toBeFocused();
    await expect(drawer.getByRole("alert")).toContainText("First name");await expect(drawer.getByRole("alert")).toContainText("Last name");
    await expect(drawer.getByLabel(requiredLabel("First name"))).toHaveAttribute("aria-invalid","true");
    await capture("inline-validation");await personalStep(page,"Fictional Wizard","Example");
    await drawer.getByLabel("Birthdate",{exact:true}).fill("2000-01-01");
  });
  await scenario("wizard Back preserves personal and address values without bypassing forward validation",async()=>{
    const drawer=entryDrawer(page);await drawer.getByRole("button",{name:"Continue",exact:true}).click();
    await expect(drawer.getByRole("heading",{name:"Address and Contact",exact:true})).toBeFocused();
    await drawer.getByLabel("Barangay",{exact:true}).fill("Fictional Barangay");await drawer.getByLabel("Contact number",{exact:true}).fill("Fictional contact");
    await drawer.getByRole("button",{name:"Back",exact:true}).click();await expect(drawer.getByLabel(requiredLabel("First name"))).toHaveValue("Fictional Wizard");
    await drawer.getByRole("button",{name:"Continue",exact:true}).click();await expect(drawer.getByLabel("Barangay",{exact:true})).toHaveValue("Fictional Barangay");
    await drawer.getByRole("button",{name:"Continue",exact:true}).click();
  });
  await scenario("wizard retains required TUPAD ID and makes batch options dependent on year",async()=>{
    const drawer=entryDrawer(page);await drawer.getByRole("button",{name:"Continue to review",exact:true}).click();await expect(drawer.getByLabel(requiredLabel("TUPAD ID"))).toBeFocused();
    await drawer.getByLabel(requiredLabel("TUPAD ID")).fill("SYNTHETIC-WIZARD-001");
    await drawer.getByLabel(requiredLabel("Program year")).selectOption("2024");const batch=drawer.getByLabel(requiredLabel("Administrative batch / group"));
    await expect(batch).toHaveValue("");await expect(batch.locator("option")).toHaveText(["Select a batch for this year",TUPAD_SOURCE_BATCHES[2].label]);
    await batch.selectOption(TUPAD_SOURCE_BATCHES[2].id);await drawer.getByLabel("Days worked",{exact:true}).fill("0");await drawer.getByLabel("Daily wage (PHP)",{exact:true}).fill("570.25");await drawer.getByLabel("Total amount (PHP)",{exact:true}).fill("0.01");
    await capture("beneficiary-desktop-step-3");await review();
  });
  await scenario("wizard review preserves exact amounts, missing values and editable sections",async()=>{
    const drawer=entryDrawer(page);await expect(drawer.getByRole("region",{name:"Review TUPAD Application and Batch",exact:true})).toContainText("0.01");
    await expect(drawer.getByRole("region",{name:"Review Personal Information",exact:true})).toContainText("Not provided");await capture("beneficiary-review");
    await drawer.getByRole("button",{name:"Edit Personal Information",exact:true}).click();await drawer.getByLabel(requiredLabel("First name")).fill("Fictional Wizard Revised");
    await programStep(page);await expect(drawer.getByLabel("Total amount (PHP)",{exact:true})).toHaveValue("0.01");await review();await expect(drawer).toContainText("Fictional Wizard Revised");
  });
  await scenario("wizard final confirmation can be cancelled without discarding the populated review",async()=>{
    const drawer=entryDrawer(page);await drawer.getByRole("button",{name:"Review & Confirm",exact:true}).click();
    await page.getByRole("alertdialog").getByRole("button",{name:"Cancel",exact:true}).click();await expect(drawer.getByRole("button",{name:"Review & Confirm",exact:true})).toBeFocused();
    await expect(drawer).toContainText("Fictional Wizard Revised");await expect(drawer).toContainText("0.01");
    await drawer.getByRole("button",{name:"Review & Confirm",exact:true}).click();
    await page.getByRole("alertdialog").getByRole("button",{name:"Create temporary record",exact:true}).evaluate(button=>{(button as HTMLButtonElement).click();(button as HTMLButtonElement).click();});
    await expect(drawer).toHaveCount(0);await expect(page.getByRole("button",{name:"Add Participant",exact:true})).toBeFocused();await expect(page.getByLabel("Temporary TUPAD workspace notice")).toContainText("1 temporary applicants");
  });
  await scenario("wizard duplicate review is non-alarming, authorized and never merges records",async()=>{
    await open();await personalStep(page,"Fictional Wizard Revised","Example");await programStep(page);
    await entryDrawer(page).getByLabel(requiredLabel("TUPAD ID")).fill("SYNTHETIC-WIZARD-001");await review();
    await expect(entryDrawer(page).getByRole("status").filter({hasText:"Possible duplicate"})).toContainText("legitimate participation in another batch");
    await capture("duplicate-warning");await discard();await expect(page.getByLabel("Temporary TUPAD workspace notice")).toContainText("1 temporary applicants");
  });
  await scenario("wizard Applicant uses existing fields without Didn't Work, payment or notes invention",async()=>{
    await page.getByRole("navigation",{name:"TUPAD management views"}).getByRole("link",{name:"Applicants",exact:true}).click();await open();await capture("applicant-desktop-step-1");
    await personalStep(page,"Fictional Applicant","Wizard Example");await programStep(page);await entryDrawer(page).getByLabel(requiredLabel("TUPAD ID")).fill("SYNTHETIC-APPLICANT-WIZARD");
    await entryDrawer(page).getByLabel(requiredLabel("Program year")).selectOption("2025");await entryDrawer(page).getByLabel(requiredLabel("Administrative batch / group")).selectOption(TUPAD_SOURCE_BATCHES[3].id);await review();
    await capture("applicant-review");await expect(entryDrawer(page)).toContainText("Participation: Manual entry");await expect(entryDrawer(page)).not.toContainText("Participation: Didn't Work");
    await entryDrawer(page).getByRole("button",{name:"Review & Confirm",exact:true}).click();await page.getByRole("alertdialog").getByRole("button",{name:"Create temporary record",exact:true}).click();await expect(entryDrawer(page)).toHaveCount(0);
    await expect(page.getByLabel("Temporary TUPAD workspace notice")).toContainText("2 temporary applicants");
  });
  await scenario("wizard keyboard focus is trapped and Escape protects partially entered information",async()=>{
    await open();await personalStep(page,"Fictional Unsaved","Example");
    for(let index=0;index<16;index++){await page.keyboard.press("Tab");await expect.poll(()=>entryDrawer(page).evaluate(node=>node.contains(document.activeElement))).toBe(true);}
    await page.keyboard.press("Escape");await expect(page.getByRole("alertdialog").getByRole("button",{name:"Keep editing",exact:true})).toBeFocused();await page.getByRole("button",{name:"Keep editing",exact:true}).click();
    await expect(entryDrawer(page).getByLabel(requiredLabel("First name"))).toHaveValue("Fictional Unsaved");
    await entryDrawer(page).getByRole("button",{name:"Close",exact:true}).click();await page.getByRole("button",{name:"Discard changes",exact:true}).click();await expect(page.getByRole("button",{name:"Add Participant",exact:true})).toBeFocused();
  });
  for(const width of [320,375,390,430,768,1024,1280,1440])await scenario(`wizard Participant fits all four steps at ${width}px`,async()=>{
    await page.setViewportSize({width,height:900});await visit("applicants");await open();
    if(width===390)await capture("participant-mobile");
    const bounds=async()=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const drawer=entryDrawer(page),box=await drawer.boundingBox();
      // A translated composited drawer may report subpixel rounding in its
      // DOMRect. CSS width and document overflow are still checked exactly.
      await expect(drawer).toHaveCSS("width",`${Math.min(width,760)}px`);
      assert.ok(box&&box.width<=width+1,JSON.stringify({viewport:width,boxWidth:box?.width}));
      const body=await drawer.locator(".record-wizard-body").boundingBox(),footer=await drawer.locator(".record-wizard-footer").boundingBox();
      assert.ok(body&&footer&&body.y+body.height<=footer.y+1&&footer.y+footer.height<=900+1);
      if(width<640)await expect(drawer.getByRole("progressbar",{name:"Form progress",exact:true})).toBeVisible();
    };
    await bounds();await personalStep(page,"Fictional Responsive","Participant");await entryDrawer(page).getByRole("button",{name:"Continue",exact:true}).click();await bounds();
    await entryDrawer(page).getByRole("button",{name:"Continue",exact:true}).click();await bounds();await entryDrawer(page).getByLabel(requiredLabel("TUPAD ID")).fill("SYNTHETIC-RESPONSIVE");
    const last=entryDrawer(page).getByLabel("Total amount (PHP)",{exact:true});await last.scrollIntoViewIfNeeded();await last.focus();
    const lastBox=await last.boundingBox(),footer=await entryDrawer(page).locator(".record-wizard-footer").boundingBox();assert.ok(lastBox&&footer&&lastBox.y+lastBox.height<=footer.y+1);
    await review();await bounds();await discard();await expect(page.getByRole("button",{name:"Add Participant",exact:true})).toBeFocused();
  });
  await scenario("wizard footer stays clear of focused fields in a reduced mobile viewport",async()=>{
    await page.setViewportSize({width:390,height:480});await visit("applicants");await open();
    await personalStep(page);await programStep(page);
    const drawer=entryDrawer(page),last=drawer.getByLabel("Total amount (PHP)",{exact:true});await last.scrollIntoViewIfNeeded();await last.focus();
    const input=await last.boundingBox(),footer=await drawer.locator(".record-wizard-footer").boundingBox();
    assert.ok(input&&footer&&input.y>=0&&input.y+input.height<=footer.y+1&&footer.y+footer.height<=481);
    await discard();await page.setViewportSize({width:1440,height:900});
  });
  await scenario("wizard reduced motion and temporary storage boundaries remain intact",async()=>{
    await page.emulateMedia({reducedMotion:"reduce"});await open();assert.ok(await entryDrawer(page).evaluate(node=>parseFloat(getComputedStyle(node).transitionDuration)<=0.001));
    await personalStep(page);await entryDrawer(page).getByRole("button",{name:"Continue",exact:true}).click();await expect(entryDrawer(page).locator('[data-motion="off"]')).toHaveCount(1);
    await discard();await page.emulateMedia({reducedMotion:"no-preference"});assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
  });
  await scenario("wizard brand palette preserves opaque controls, contrast and mobile fallbacks",async()=>{
    await open();const drawer=entryDrawer(page);
    await expect(drawer.getByRole("heading",{name:"Add Participant",exact:true})).toHaveCSS("color","rgb(126, 33, 42)");
    await expect(drawer).toHaveCSS("backdrop-filter","blur(8px)");
    for(const dark of [false,true]){
      await page.evaluate(value=>document.documentElement.classList.toggle("dark",value),dark);
      const checks=await drawer.evaluate(node=>{
        const canvas=document.createElement("canvas");canvas.width=canvas.height=1;const ctx=canvas.getContext("2d")!;
        const input=getComputedStyle(node.querySelector("input")!),notice=getComputedStyle(node.querySelector(".record-wizard-notice")!);
        // Anonymous callbacks avoid test-transpiler name helpers escaping into
        // the browser's isolated evaluate context.
        const colors=[input.color,input.backgroundColor,notice.color,notice.backgroundColor].map(color=>{
          ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return Array.from(ctx.getImageData(0,0,1,1).data);
        });
        const light=colors.map(rgb=>rgb.slice(0,3).map(value=>value/255).map(value=>value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4).reduce((sum,value,index)=>sum+value*[0.2126,0.7152,0.0722][index],0));
        return {inputAlpha:colors[1][3],inputContrast:(Math.max(light[0],light[1])+0.05)/(Math.min(light[0],light[1])+0.05),noticeContrast:(Math.max(light[2],light[3])+0.05)/(Math.min(light[2],light[3])+0.05)};
      });
      assert.equal(checks.inputAlpha,255);assert.ok(checks.inputContrast>=4.5);assert.ok(checks.noticeContrast>=4.5);
    }
    await page.evaluate(()=>document.documentElement.classList.remove("dark"));
    await page.setViewportSize({width:390,height:900});await expect(drawer).toHaveCSS("backdrop-filter","none");
    await page.emulateMedia({contrast:"more"});await expect(drawer).toHaveCSS("background-color","rgb(255, 255, 255)");await expect(drawer).toHaveCSS("backdrop-filter","none");
    await page.emulateMedia({contrast:"no-preference"});await drawer.getByRole("button",{name:"Cancel",exact:true}).click();await expect(drawer).toHaveCount(0);
  });
}

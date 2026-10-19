import { expect, type Page } from "@playwright/test";
export const requiredLabel=(label:string)=>new RegExp("^"+label+"\\s*\\(required\\)$");
export const entryDrawer=(page:Page)=>page.getByRole("dialog",{name:/^Add (Beneficiary|Applicant)$/});
export async function personalStep(page:Page,first="Fictional",last="T3 Example"){
  const drawer=entryDrawer(page);
  await drawer.getByLabel(requiredLabel("First name")).fill(first);
  await drawer.getByLabel(requiredLabel("Last name")).fill(last);
}
export async function programStep(page:Page){
  const drawer=entryDrawer(page);
  await drawer.getByRole("button",{name:"Continue",exact:true}).click();
  await expect(drawer.getByRole("heading",{name:"Address and Contact",exact:true})).toBeVisible();
  await drawer.getByRole("button",{name:"Continue",exact:true}).click();
  await expect(drawer.getByRole("heading",{name:"Program Information",exact:true})).toBeVisible();
}
export async function finalConfirmation(page:Page){
  const drawer=entryDrawer(page);
  await drawer.getByRole("button",{name:"Continue to review",exact:true}).click();
  await expect(drawer.getByRole("heading",{name:"Review & Confirm",exact:true})).toBeVisible();
  await drawer.getByRole("button",{name:"Review & Confirm",exact:true}).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
}

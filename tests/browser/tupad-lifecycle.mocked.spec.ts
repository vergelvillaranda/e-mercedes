import { test, expect, type Page } from "@playwright/test";
const origin="http://127.0.0.1:4318";
async function open(page:Page,query=''){
 await page.context().route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await page.goto('/login');await page.getByLabel('Email address').fill('operator@example.invalid');await page.getByLabel('Password',{exact:true}).fill('Synthetic-only-password-123!');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(origin+'/dashboard');
 await page.goto('/__r03/records-components?lifecycle'+query);await expect(page.getByRole('heading',{name:'Synthetic TUPAD lifecycle fixture'})).toBeVisible();
}
const commit=(page:Page)=>page.evaluate(()=>window.dispatchEvent(new Event('fixture-commit')));
test('delete and restore confirm, wait for success, refresh rows, and prevent duplicate submissions',async({page})=>{
 await open(page);await page.getByRole('button',{name:'Delete applicant',exact:true}).click();const dialog=page.getByRole('alertdialog');await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(page.getByTestId('requests')).toHaveText('0');
 await page.getByRole('button',{name:'Delete applicant',exact:true}).click();await dialog.getByRole('button',{name:'Delete applicant',exact:true}).click();await expect(dialog.getByRole('button',{name:'Working…',exact:true})).toBeDisabled();await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);await expect(page.getByTestId('requests')).toHaveText('1');
 await dialog.getByRole('button',{name:'Working…',exact:true}).evaluate((b:HTMLButtonElement)=>{b.click();b.click();});await expect(page.getByTestId('requests')).toHaveText('1');await commit(page);
 await expect(page.getByRole('region',{name:'Recently Deleted applicants'})).toBeVisible();await expect(page.locator('[data-sonner-toast]')).toHaveCount(1);await expect(page.locator('[data-sonner-toast]')).toContainText('Applicant moved to Recently Deleted. Restore within 3 days.');
 await page.getByRole('button',{name:'Restore applicant',exact:true}).click();await expect(dialog).toContainText('original information');await dialog.getByRole('button',{name:'Restore applicant',exact:true}).click();await expect(page.getByTestId('requests')).toHaveText('2');await commit(page);await expect(page.getByText('Active synthetic applicant',{exact:true})).toBeVisible();await expect(page.locator('[data-sonner-toast]')).toHaveCount(1);await expect(page.locator('[data-sonner-toast]')).toContainText('Applicant restored successfully.');
});
test('failed deletion shows one error and keeps the applicant active',async({page})=>{
 await open(page,'&fail');await page.getByRole('button',{name:'Delete applicant',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'Delete applicant',exact:true}).click();await expect(page.getByTestId('requests')).toHaveText('1');await commit(page);await expect(page.locator('[data-sonner-toast]')).toHaveCount(1);await expect(page.locator('[data-sonner-toast]')).toContainText('The operation was not saved');await expect(page.getByText('Active synthetic applicant',{exact:true})).toBeVisible();
});
test('unauthorized and expired records have no delete/restore affordances',async({page})=>{
 await open(page,'&denied');await expect(page.getByRole('button',{name:'Delete applicant',exact:true})).toHaveCount(0);
 await page.goto('/__r03/records-components?lifecycle&trash&expired');await expect(page.getByText(/Recovery expired/)).toBeVisible();await expect(page.getByRole('button',{name:'Restore applicant',exact:true})).toHaveCount(0);
});
for(const [action,message] of [['approve','Applicant approved successfully.'],['not_approve','Applicant marked as Not Approved.'],['reopen','Application reopened for review.']] as const)test(`${action} confirms before the server result and emits one success toast`,async({page})=>{
 await open(page);await page.getByRole('button',{name:action,exact:true}).click();const dialog=page.getByRole('alertdialog');await expect(dialog).toBeVisible();if(action!=='approve')await dialog.getByLabel(/Decision reason/).fill('Synthetic review reason');await dialog.getByRole('button',{name:/^Confirm /}).click();await expect(page.getByTestId('requests')).toHaveText('1');await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);await commit(page);await expect(dialog).toHaveCount(0);await expect(page.locator('[data-sonner-toast]')).toHaveCount(1);await expect(page.locator('[data-sonner-toast]')).toContainText(message);
});

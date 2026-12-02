import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reportingPeriod} from '../../src/features/dashboard/dates';
import {loadOfficeCalendar} from '../../src/features/dashboard/calendar.server';
import type {AuthorizationContext} from '../../src/lib/auth/types';
const context=(allowed:boolean)=>({user:{id:'test-only'},profile:{accountStatus:'ACTIVE'},role:{key:'VIEWER'},permissions:allowed?['dashboard.view']:[],programs:[]}) as unknown as AuthorizationContext;
test('reporting period follows Manila weekdays, includes today and does not invent holidays',()=>{
 assert.deepEqual(reportingPeriod(new Date('2026-11-10T15:59:59Z')),{month:'2026-11',today:'2026-11-10',total:21,elapsed:7,remaining:14,progress:33});
 assert.equal(reportingPeriod(new Date('2026-11-10T16:00:00Z')).elapsed,8);
 assert.equal(reportingPeriod(new Date('2026-11-01T00:00:00Z')).elapsed,0);
});
test('calendar remains unavailable until its release flag is enabled',async()=>{
 const prior=process.env.DASHBOARD_CALENDAR_ENABLED;try{process.env.DASHBOARD_CALENDAR_ENABLED='false';const state=await loadOfficeCalendar(context(true),'2026-11');assert.equal(state.ready,false);assert.equal(state.manage,false);assert.deepEqual(state.events,[]);await assert.rejects(()=>loadOfficeCalendar(context(false),'2026-11'));}finally{if(prior===undefined)delete process.env.DASHBOARD_CALENDAR_ENABLED;else process.env.DASHBOARD_CALENDAR_ENABLED=prior;}
 const ui=readFileSync('src/features/dashboard/office-calendar.tsx','utf8');assert.ok(ui.includes('<DirectoryExport program="CALENDAR"'));assert.ok(ui.includes('allowed={state.ready}'));assert.ok(ui.includes('saveDashboardActivity'));
});

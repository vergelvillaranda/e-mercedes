import test from 'node:test';
import assert from 'node:assert/strict';
import {canReadJobFairs,assertJobFairsAccess} from '../../src/features/job-fairs/access';
import type {AuthorizationContext} from '../../src/lib/auth/types';
const context=(key:AuthorizationContext['role']['key'],permissions:AuthorizationContext['permissions'],programs:AuthorizationContext['programs']=[])=>({user:{id:'test-only'},profile:{accountStatus:'ACTIVE'},role:{key},permissions,programs}) as AuthorizationContext;
test('Job Fairs database release requires active authorization, domain grants and program scope',()=>{
 const prior=process.env.JOB_FAIRS_ENABLED;try{process.env.JOB_FAIRS_ENABLED='true';
 const admin=context('SUPER_ADMIN',['job_fairs.view','job_fairs.export']);assert.ok(canReadJobFairs(admin));assert.doesNotThrow(()=>assertJobFairsAccess(admin,'export'));
 assert.equal(canReadJobFairs(context('SUPER_ADMIN',[])),false);assert.equal(canReadJobFairs(context('VIEWER',[])),false);assert.equal(canReadJobFairs(context('STAFF',['job_fairs.view'])),false);
 const viewer=context('STAFF',['job_fairs.view'],['JOB_FAIRS']);assert.ok(canReadJobFairs(viewer));assert.throws(()=>assertJobFairsAccess(viewer,'export'));
 process.env.JOB_FAIRS_ENABLED='false';assert.equal(canReadJobFairs(admin),false);
 }finally{if(prior===undefined)delete process.env.JOB_FAIRS_ENABLED;else process.env.JOB_FAIRS_ENABLED=prior;}
});

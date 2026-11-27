import type {AuthorizationContext} from '@/lib/auth/types';
import {AccessError,canPerformProgramOperation} from '@/lib/auth/policy';
import {isJobFairsEnabled} from '@/config/release';
export function canReadJobFairs(c:AuthorizationContext){return isJobFairsEnabled()&&canPerformProgramOperation(c,'JOB_FAIRS','job_fairs.view');}
export function assertJobFairsAccess(c:AuthorizationContext,operation:'view'|'export'='view'){if(!canReadJobFairs(c)||(operation==='export'&&!canPerformProgramOperation(c,'JOB_FAIRS','job_fairs.export')))throw new AccessError('forbidden');return c;}

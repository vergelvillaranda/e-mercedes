import {ofwAccessScope} from '@/features/ofw-registry/service.server';
import {childLaborAccessScope} from "@/features/child-labor/service.server";
import "server-only";
import {createHash} from "node:crypto";
import type {AuthorizationContext} from "./types";
import {sql} from "drizzle-orm";
import {getDatabase} from "@/db";
import {applicationTable} from "@/db/namespace-sql";
import {canPerformProgramOperation} from "./policy";
export async function privateCacheScope(context:AuthorizationContext){
 let delegations:unknown=null;
 if(context.role.key!=='SUPER_ADMIN'&&canPerformProgramOperation(context,'TUPAD','tupad.view')){
  const [rights]=await getDatabase().execute(sql`SELECT EXISTS(SELECT 1 FROM ${applicationTable('tupad_creator_authorizations')} WHERE user_id=${context.user.id}::uuid) AS creator,(SELECT coalesce(jsonb_agg(capability ORDER BY capability),'[]'::jsonb) FROM ${applicationTable('tupad_reviewer_authorizations')} WHERE user_id=${context.user.id}::uuid) AS reviewer`);delegations=rights;
 }
 return createHash('sha256').update(JSON.stringify([context.user.id,context.profile.roleId,context.profile.accountStatus,[...context.permissions].sort(),[...context.programs].sort(),delegations,...(process.env.OFW_REGISTRY_ENABLED==='true'?[await ofwAccessScope(context)]:[]),...['TUPAD_LIFECYCLE_ENABLED','TUPAD_APPROVED_TRASH_ENABLED','SPES_LIFECYCLE_ENABLED','SPES_APPROVAL_ENABLED','JOB_FAIRS_ENABLED','JOB_FAIRS_MANAGEMENT_ENABLED'].map(key=>process.env[key]==='true'),...(process.env.CHILD_LABOR_ENABLED==='true'?[await childLaborAccessScope(context)]:[])])).digest('hex');
}

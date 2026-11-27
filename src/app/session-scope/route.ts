import {assertOfwAccess} from '@/features/ofw-registry/service.server';
import {assertChildLaborAccess} from "@/features/child-labor/service.server";
import {requireActiveProfile} from "@/lib/auth/server";
import {privateCacheScope} from "@/lib/auth/cache-scope.server";
import {assertPermission,assertProgramAccess} from "@/lib/auth/policy";
import {protectedRoutes} from "@/lib/auth/routes";
import {isReleaseRouteEnabled} from "@/config/release";
export const dynamic='force-dynamic';
export async function GET(request:Request){const headers={'Cache-Control':'private, no-store','Vary':'Cookie'};try{const path=new URL(request.url).searchParams.get('path')??'',rule=protectedRoutes[path];if(!rule||!isReleaseRouteEnabled(path))throw Error('Denied');const context=await requireActiveProfile();if(path==="/programs/child-labor")await assertChildLaborAccess(context);else if(path==='/programs/ofw')await assertOfwAccess(context);else if(rule.program)assertProgramAccess(context,rule.program,rule.permission);else assertPermission(context,rule.permission);return Response.json({scope:await privateCacheScope(context)},{headers});}catch{return Response.json({error:'Access could not be verified.'},{status:403,headers});}}

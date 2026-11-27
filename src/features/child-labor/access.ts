import type {AuthorizationContext} from '@/lib/auth/types';
/** SUPER_ADMIN is necessary, never sufficient. Empty approval list denies everyone. */
export function childLaborAccountEligible(c:AuthorizationContext,env:Record<string,string|undefined>=process.env){
 const ids=(env.CHILD_LABOR_APPROVED_USER_IDS??'').split(',').map(v=>v.trim()).filter(Boolean);
 return env.CHILD_LABOR_ENABLED==='true'&&c.role.key==='SUPER_ADMIN'&&c.profile.accountStatus==='ACTIVE'&&c.profile.id===c.user.id&&ids.length>0&&ids.every(id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))&&ids.includes(c.user.id);
}

import {requirePageAccess} from '@/lib/auth/server';
import {readOfwPage} from '@/features/ofw-registry/service.server';
import {OfwRegistry} from '@/features/ofw-registry/workspace';
export const metadata={title:'OFW Assistance | E-Peso Mercedes'};
export default async function Page(){const c=await requirePageAccess('/programs/ofw');return <OfwRegistry initial={await readOfwPage(c,{})}/>;}

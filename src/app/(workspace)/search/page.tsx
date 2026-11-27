import {ofwAccessScope} from '@/features/ofw-registry/service.server';
import { isTupadOnlyRelease } from "@/config/release";
import { getModuleMetadata } from "@/components/layout/module-placeholder";
import { requirePageAccess } from "@/lib/auth/server";
import { getSearchModules } from "@/features/search/service.server";
import { SearchWorkspace } from "@/features/search/search-workspace";

export const metadata = getModuleMetadata("/search");

export default async function Page() {
  const context = await requirePageAccess("/search");
  const scopeContext=await ofwAccessScope(context)?context:{...context,permissions:context.permissions.filter(p=>!p.startsWith('ofw.'))};
  return <SearchWorkspace tupadOnly={isTupadOnlyRelease()} liveTupad modules={getSearchModules(scopeContext)} />;
}

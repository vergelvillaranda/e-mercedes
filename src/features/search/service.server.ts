import "server-only";
import {ofwAccountEligible} from '@/features/ofw-registry/access';
import { AccessError, assertPermission, canPerformProgramOperation } from "@/lib/auth/policy";
import { protectedRoutes } from "@/lib/auth/routes";
import type { AuthorizationContext } from "@/lib/auth/types";
import { SEARCH_MODULES, SEARCH_INPUT, SEARCH_RESPONSE, type SearchPage } from "./model";
import { SYNTHETIC_SEARCH_PROVIDERS, type SearchProvider } from "./providers.server";
import { isTupadOnlyRelease,isSpesStagingEnabled } from "@/config/release";

export class SearchInputError extends Error { constructor() { super("INVALID_SEARCH_INPUT"); } }
export function getSearchModules(context: AuthorizationContext) {
  assertPermission(context, "search.use");
  return SEARCH_MODULES.filter(module => (!isTupadOnlyRelease() || module.program === "OFW"&&ofwAccountEligible(context) || module.program === "TUPAD" || module.program==="SPES"&&isSpesStagingEnabled()) && canPerformProgramOperation(context, module.program, protectedRoutes[module.href].permission));
}
/** No cross-request cache, unrestricted table query or browser-side authorization.
 * The fixed trusted registry is not supplied by a request. Injection is for tests.
 * Providers count only their own authorized records; offsets compose bounded pages.
 */
export async function searchSyntheticRecords(context: AuthorizationContext, input: unknown,
  providers: readonly SearchProvider[] = SYNTHETIC_SEARCH_PROVIDERS, source:SearchPage["source"]="synthetic"): Promise<SearchPage> {
  if (isTupadOnlyRelease() && source !== "verified") throw new AccessError("forbidden");
  const allowed = getSearchModules(context), parsed = SEARCH_INPUT.safeParse(input);
  if (!parsed.success) throw new SearchInputError();
  const { query, module, page, pageSize } = parsed.data;
  if (module !== "all" && !allowed.some(value => value.program === module)) throw new AccessError("forbidden");
  if (!query) return { source,state:"idle",results:[],total:0,page:1,pageSize };
  let skip = (page - 1) * pageSize, remaining = pageSize, total = 0;
  const results: SearchPage["results"][number][] = [];
  for (const definition of allowed.filter(value => module === "all" || value.program === module)) {
    const provider = providers.find(value => value.module.program === definition.program);
    if (!provider) throw new Error("SEARCH_PROVIDER_UNAVAILABLE");
    const found = await provider.search(context, query, { offset:skip, limit:remaining });
    if (!Number.isSafeInteger(found.total) || found.total < 0 || found.hits.length > remaining ||
      found.hits.length !== Math.min(remaining, Math.max(0,found.total-skip))) throw new Error("INVALID_SEARCH_PROVIDER_PAGE");
    total += found.total; skip = Math.max(0, skip - found.total); remaining -= found.hits.length;
    for (const hit of found.hits) results.push({ key:hit.key,title:hit.title,summary:hit.summary,status:hit.status,
      module:definition.program,label:definition.label,href:definition.href });
  }
  const response = { source,state:"ready" as const,results,total,page,pageSize };
  if (!SEARCH_RESPONSE.safeParse(response).success) throw new Error("INVALID_SEARCH_PROVIDER_RESULT");
  return response;
}

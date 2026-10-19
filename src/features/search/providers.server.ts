import "server-only";
import type { AuthorizationContext } from "@/lib/auth/types";
import { assertPermission, assertProgramAccess } from "@/lib/auth/policy";
import { protectedRoutes } from "@/lib/auth/routes";
import { TUPAD_DEMO_RECORDS } from "@/features/tupad/demo-data.server";
import { SPES_DEMO_RECORDS } from "@/features/spes/demo-data.server";
import { LIVELIHOOD_DEMO_RECORDS } from "@/features/livelihood/demo-data.server";
import { OFW_DEMO_RECORDS } from "@/features/ofw/demo-data.server";
import { TESDA_DEMO_RECORDS } from "@/features/tesda/demo-data.server";
import { JOB_SEEKERS_DEMO_RECORDS } from "@/features/job-seekers/demo-data.server";
import { JOB_REFERRALS_DEMO_RECORDS } from "@/features/job-referrals/demo-data.server";
import { CDSP_DEMO_RECORDS } from "@/features/cdsp/demo-data.server";
import { GIP_DEMO_RECORDS } from "@/features/gip/demo-data.server";
import { ARTA_DEMO_RECORDS } from "@/features/arta/demo-data.server";
import { SEARCH_MODULES, normalizeSearchQuery, type SearchModule } from "./model";

export type SearchHit = Readonly<{ key: string; title: string; summary: string; status: string }>;
/** Live adapters must apply the same scope BEFORE count/select, with bounded
 * SQL pagination. This contract is implemented only by static synthetic adapters.
 * Internal IDs, contact, provenance and amounts are deliberately not searched. */
export type SearchProvider = Readonly<{ module: SearchModule; search: (context: AuthorizationContext,
  query: string, window: { offset: number; limit: number }) => Promise<{ total: number; hits: readonly SearchHit[] }> }>;

function adapter<T extends { demonstration: true }>(module: SearchModule, records: readonly T[],
  projection: (record: T) => { title: string; fields: readonly (string | null)[]; status: string }): SearchProvider {
  return { module, async search(context, query, { offset, limit }) {
    assertPermission(context, "search.use");
    assertProgramAccess(context, module.program, protectedRoutes[module.href].permission);
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 0 || limit > 50) throw new Error("INVALID_SEARCH_WINDOW");
    // Projection and literal matching occur only inside the authorized adapter.
    const matches = records.flatMap((record, index) => {
      if (record.demonstration !== true) throw new Error("SYNTHETIC_SEARCH_REQUIRED");
      const value = projection(record), fields = [value.title, ...value.fields, value.status];
      if (!fields.some(field => field && normalizeSearchQuery(field).includes(query))) return [];
      return [{ key: `synthetic-search-${module.program}-${index + 1}`, title: value.title,
        summary: value.fields.filter(Boolean).join(" · ").slice(0,240), status: value.status }];
    });
    return { total: matches.length, hits: matches.slice(offset, offset + limit) };
  } };
}
const moduleFor = (program: SearchModule["program"]) => SEARCH_MODULES.find(module => module.program === program)!;
export const SYNTHETIC_SEARCH_PROVIDERS: readonly SearchProvider[] = [
  adapter(moduleFor("TUPAD"), TUPAD_DEMO_RECORDS, r => ({ title:r.fullName, fields:[r.barangay,r.municipality,r.batchPeriod], status:r.status })),
  adapter(moduleFor("SPES"), SPES_DEMO_RECORDS, r => ({ title:r.studentName, fields:[r.school,r.assignedEmployer], status:r.applicationStatus })),
  adapter(moduleFor("LIVELIHOOD"), LIVELIHOOD_DEMO_RECORDS, r => ({ title:r.applicantName, fields:[r.projectType,r.dateFiled], status:r.status })),
  adapter(moduleFor("OFW"), OFW_DEMO_RECORDS, r => ({ title:r.applicantName, fields:[r.destinationCountry,r.recruitmentAgency], status:r.status })),
  adapter(moduleFor("TESDA"), TESDA_DEMO_RECORDS, r => ({ title:r.traineeName, fields:[r.course,r.trainingProvider,r.schedule], status:r.status })),
  adapter(moduleFor("JOB_SEEKERS"), JOB_SEEKERS_DEMO_RECORDS, r => ({ title:r.fullName, fields:[r.skillField,r.dateRegistered], status:r.status })),
  adapter(moduleFor("JOB_REFERRALS"), JOB_REFERRALS_DEMO_RECORDS, r => ({ title:r.applicantName, fields:[r.employer,r.position,r.dateIssued], status:r.status })),
  adapter(moduleFor("CDSP"), CDSP_DEMO_RECORDS, r => ({ title:r.beneficiaryGroup, fields:[r.activity,r.activityDate], status:r.status })),
  adapter(moduleFor("GIP"), GIP_DEMO_RECORDS, r => ({ title:r.internName, fields:[r.assignedOffice,r.startDate], status:r.status })),
  adapter(moduleFor("ARTA"), ARTA_DEMO_RECORDS, r => ({ title:r.serviceTransaction, fields:[r.reportingMonth], status:r.status })),
];

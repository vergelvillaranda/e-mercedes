import "server-only";
import { TUPAD_RUNTIME_COLUMNS } from "@/features/tupad/persistence/privileges";
import { SPES_RUNTIME_COLUMNS } from "@/features/spes/persistence/privileges";
import { LIVELIHOOD_RUNTIME_COLUMNS } from "@/features/livelihood/persistence/privileges";
import { OFW_RUNTIME_COLUMNS } from "@/features/ofw/persistence/privileges";
import { TESDA_RUNTIME_COLUMNS } from "@/features/tesda/persistence/privileges";
import { JOB_SEEKERS_RUNTIME_COLUMNS } from "@/features/job-seekers/persistence/privileges";
import { JOB_REFERRALS_RUNTIME_COLUMNS } from "@/features/job-referrals/persistence/privileges";
import {
  CDSP_PARTICIPANT_RUNTIME_COLUMNS,
  CDSP_RUNTIME_COLUMNS,
  CDSP_SCHOOL_RUNTIME_COLUMNS,
} from "@/features/cdsp/persistence/privileges";
import { GIP_RUNTIME_COLUMNS } from "@/features/gip/persistence/privileges";
import { ARTA_RUNTIME_COLUMNS } from "@/features/arta/persistence/privileges";

export type ColumnRights = { readonly select?: readonly string[]; readonly insert?: readonly string[]; readonly update?: readonly string[] };
// Explicit reviewed order, NOT the active Drizzle journal. Job Seekers must
// precede optional Job Referrals links. No implicit discovery/ALL/future grants.
export const CANDIDATES = [
  {module:"tupad",table:"tupad_participations",enum:"tupad_status",dependsOn:[],columns:TUPAD_RUNTIME_COLUMNS,hash:"6190f1a2bb3c0034c265d2bf65f8df9470e07b611b1ffd700aa67851e2d0e799"},
  {module:"spes",table:"spes_applications",enum:"spes_status",dependsOn:[],columns:SPES_RUNTIME_COLUMNS,hash:"68fb685b72c6b8e099a6cf554d52f5d804da23b0866e1ad1cd337d1cdeb3f893"},
  {module:"livelihood",table:"livelihood_applications",enum:"livelihood_status",dependsOn:[],columns:LIVELIHOOD_RUNTIME_COLUMNS,hash:"64822f26a09c673a53d9d0febda201412d0e849b7a4865391d1ca23f47b2cf29"},
  {module:"ofw",table:"ofw_applications",enum:"ofw_status",dependsOn:[],columns:OFW_RUNTIME_COLUMNS,hash:"50c712df8523986ae87dee7b965c725d0b984189cb141b9b58f9165af1916c5c"},
  {module:"tesda",table:"tesda_applications",enum:"tesda_status",dependsOn:[],columns:TESDA_RUNTIME_COLUMNS,hash:"41637d2504c075bf5b98a1eb5e38d0429f7614566401f00c1e9aa31fd88e2ed3"},
  {module:"job-seekers",table:"job_seekers",enum:"job_seekers_status",dependsOn:[],columns:JOB_SEEKERS_RUNTIME_COLUMNS,hash:"29df35d5518d8f1b59691f518fcc4241f7228950cba37cc5005ab0442b8a1c29"},
  {module:"job-referrals",table:"job_referrals",enum:"job_referrals_status",dependsOn:["job-seekers"],columns:JOB_REFERRALS_RUNTIME_COLUMNS,hash:"d9d3e0d400ca665656d1958edfc9a416f9fb12131aae61773769caebba711ce2"},
  {module:"cdsp",table:"cdsp_activities",enum:null,dependsOn:[],columns:CDSP_RUNTIME_COLUMNS,hash:"9cebf964404a7ac98e357d72d3018ad22f41b8542b5a649de40bf0697cba4306"},
  {module:"gip",table:"gip_internships",enum:"gip_status",dependsOn:[],columns:GIP_RUNTIME_COLUMNS,hash:"d93d132cba4a7acf509256866c1ed6bb74d896c2aded2f565f6f93f2bd29c104"},
  {module:"arta",table:"arta_records",enum:"arta_status",dependsOn:[],columns:ARTA_RUNTIME_COLUMNS,hash:"75fd478dcd74a2d99a86087ccf73724fc63cb7761caecbe43faef0ab8e8b6483"},
] as const;
export const FOUNDATION_RIGHTS: Readonly<Record<string,ColumnRights>> = {
  profiles:{select:["id","full_name","username","position_id","role_id","account_status","last_login_at","created_at","updated_at"],update:["last_login_at"]},
  roles:{select:["id","key","name","description","is_system","created_at","updated_at"]},permissions:{select:["id","key"]},
  role_permissions:{select:["role_id","permission_id"]},user_program_assignments:{select:["user_id","program_key"]},positions:{},
  audit_logs:{insert:["id","actor_kind","actor_user_id","action","entity_type","entity_id","old_values","new_values","metadata","ip_address","user_agent","created_at"]},
};
export type CandidateModule = typeof CANDIDATES[number]["module"];
export function runtimeRights(modules:readonly CandidateModule[]):Readonly<Record<string,ColumnRights>> {
  if(!modules.length||new Set(modules).size!==modules.length||modules.some(name=>!CANDIDATES.some(item=>item.module===name)))throw new Error("RUNTIME_SCOPE_INVALID");
  const rights:Record<string,ColumnRights>={...FOUNDATION_RIGHTS};
  for(const candidate of CANDIDATES.filter(item=>modules.includes(item.module)))rights[candidate.table]=candidate.columns;
  if(modules.includes("cdsp")) {
    rights.cdsp_schools = CDSP_SCHOOL_RUNTIME_COLUMNS;
    rights.cdsp_participants = CDSP_PARTICIPANT_RUNTIME_COLUMNS;
  }
  // Referral UUID validation alone must never grant Job Seekers record reads.
  if(modules.includes("job-referrals")&&!modules.includes("job-seekers"))rights.job_seekers={select:["id"]};
  return rights;
}

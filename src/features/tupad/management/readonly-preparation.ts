import "server-only";
import { z } from "zod";
import { tupadActivationPlan } from "./activation-plan";
import { prepareTupadReadConfiguration } from "./read-adapter";
import { tupadReadonlyGrantSql } from "./runtime-privileges";
import { TupadPersistenceError } from "../persistence/errors";

const approvedTarget=z.object({
  projectRef:z.literal("dmxsxayvyvivxvvxvodx"),systemIdentifier:z.literal("7690937582311211359"),
  host:z.literal("aws-0-ap-northeast-1.pooler.supabase.com"),port:z.union([z.literal(5432),z.literal(6543)]),
  database:z.literal("postgres"),schema:z.literal("app"),runtimeRole:z.string().regex(/^epeso_tupad_readonly_[a-z0-9_]{1,32}$/),
  username:z.string().regex(/^epeso_tupad_readonly_[a-z0-9_]{1,32}\.dmxsxayvyvivxvvxvodx$/),
}).strict();
export type TupadReadonlyTarget=z.infer<typeof approvedTarget>;

/** Pure preparation, NOT activation. No process.env lookup, connection, page
 * binding, owner fallback or declaration of effective database privileges.
 * The future caller must verify provider/system identity, catalog/guards and
 * authenticated ACTIVE/RBAC/assignment checks before exposing any records. */
export function prepareTupadReadonlyActivation(environment:Record<string,string|undefined>,target:TupadReadonlyTarget){
  if(environment.TUPAD_PERSISTENCE_MODE===undefined||environment.TUPAD_PERSISTENCE_MODE==="disabled")return {state:"disabled" as const};
  try{
    if(environment.TUPAD_PERSISTENCE_MODE!=="readonly")throw new Error();
    const expected=approvedTarget.parse(target);
    if(expected.username!==`${expected.runtimeRole}.${expected.projectRef}`)throw new Error();
    const configuration=prepareTupadReadConfiguration(environment,expected,`https://${expected.projectRef}.supabase.co`);
    return {state:"catalog_verification_required" as const,activationAuthorized:false as const,target:expected,configuration};
  }catch{throw new TupadPersistenceError("unavailable");}
}

/** Offline proposal; NOLOGIN/PASSWORD NULL until a separately authorized secret
 * installation and restricted-connection verification. Never execute this in
 * a request. PUBLIC dependency resolution remains a separate approval gate. */
export function tupadReadonlyProvisioningProposal(root:string,username:string){
  approvedTarget.shape.runtimeRole.parse(username);
  const migrations=tupadActivationPlan(root).map(({file,hash})=>({file,hash}));
  const role=`"${username}"`;
  return Object.freeze({
    executionAuthorized:false,username,migrations,
    prepareSql:`CREATE ROLE ${role} NOLOGIN PASSWORD NULL NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;\n${tupadReadonlyGrantSql(username,"postgres")}`,
    disableSql:`ALTER ROLE ${role} NOLOGIN PASSWORD NULL;`,
    requiredChecks:["independent project/system identity and TLS","non-owner maintenance/runtime separation; no memberships or grant options",
      "exact column rights, no effective DDL/TEMP across connectable databases; no callable user functions, sequences or private API grants",
      "provider-approved TEMP dependency inventory and rollback; preserve PUBLIC CONNECT",
      "Auth login/logout audit and last_login_at writes require separate restricted auth-writer credentials, NOT this read-only role",
      "pg_net/other PUBLIC provider-owned privileges and large-object capabilities require explicit provider/owner review",
      "disable is not session termination; drain owned application connections and reverify before privilege cleanup"],
    blockedServices:["Auth","Data API/PostgREST (including RPC)","Storage","Realtime","poolers/monitoring","other unidentified consumers"],
    hostedActivation:"BLOCKED until separately approved provisioning, provider dependency resolution, catalog verification and page binding",
  });
}

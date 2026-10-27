import "server-only";
import { privateImportMigrationArtifacts } from "./private-import-gate";

/** TUPAD only. No SQL execution, journal changes, schema renaming or enum
 * recreation. The old flat table stays unbound and receives no runtime grants. */
export function tupadActivationPlan(root:string){
  const artifacts=privateImportMigrationArtifacts(root);
  const dependencies=[[],[artifacts[0].file],[artifacts[1].file],[artifacts[2].file],[artifacts[3].file],[artifacts[4].file]];
  const purpose=["Existing foundation and Auth/profile relationships","Existing integrity and private-schema guards","Required app.tupad_status; preserve legacy flat candidate without binding it","Normalized people, batches, participations, source provenance","Nullable application decisions and immutable decision history; no historical backfill","Private warning reviews, migration ledger and import/defer accounting"];
  return Object.freeze(artifacts.map((artifact,index)=>Object.freeze({...artifact,dependsOn:Object.freeze(dependencies[index]),purpose:purpose[index],existingFoundation:index<2})));
}

/** Proposal only. PUBLIC is additive: neither NOINHERIT, role REVOKE, schema
 * isolation nor read-only session defaults cancel PUBLIC TEMP. Leave CONNECT
 * alone. Provider/service ownership and recovery must be approved first.
 * https://supabase.com/docs/guides/troubleshooting/custom-role-inherits-privileges-that-were-not-explicitly-granted-ddaa1c */
export function tupadTempResolutionPlan(input:{database:string;runtimeRole:string;verifiedTempDependents:readonly string[];dependencyOwnershipVerified:boolean}){
  const identifier=/^[a-z][a-z0-9_]{1,62}$/;
  if(!input.dependencyOwnershipVerified||![input.database,input.runtimeRole,...input.verifiedTempDependents].every(value=>identifier.test(value))||new Set(input.verifiedTempDependents).size!==input.verifiedTempDependents.length||input.verifiedTempDependents.includes(input.runtimeRole))throw new Error("TEMP_DEPENDENCY_REVIEW_REQUIRED");
  const quote=(name:string)=>`"${name}"`;
  return Object.freeze({
    requiresSeparateApproval:true,providerDependent:true,preservesPublicConnect:true,
    sql:`-- Independently approved proposal only. Execute atomically, never in the runtime.\nDO $target$ BEGIN IF current_database()<>'${input.database}' THEN RAISE EXCEPTION 'TEMP_TARGET_REFUSED'; END IF; END $target$;\n${input.verifiedTempDependents.map(role=>`GRANT TEMPORARY ON DATABASE ${quote(input.database)} TO ${quote(role)};`).join("\n")}\nREVOKE TEMPORARY ON DATABASE ${quote(input.database)} FROM PUBLIC;\nDO $effective$ BEGIN IF has_database_privilege('${input.runtimeRole}',current_database(),'TEMP') THEN RAISE EXCEPTION 'EFFECTIVE_TEMP_STILL_PRESENT'; END IF; END $effective$;`,
    rollback:`-- Owner-authorized rollback only: restore original reviewed ACLs. Keep runtime bindings disabled while TEMP is effective. Never revoke PUBLIC CONNECT or terminate provider sessions.`,
    remaining:"Verify all dependent owners, provider-managed function/schema exposure, pooler role support and recovery; retain strict catalog gates if any condition is unresolved.",
  });
}

import "server-only";
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { CANDIDATES } from "./candidates";

/** Offline artifact only. No client, connection/env loader, migrator or journal
 * writer. Reviewed SQL stays byte-identical outside the active migration set. */
export function candidateMigrationPlan(root:string) {
  try {
    const directory=realpathSync(root),seen=new Set<string>();
    return Object.freeze(CANDIDATES.map((candidate,index)=>{
      if(candidate.dependsOn.some(name=>!seen.has(name)))throw new Error();
      const file=`src/features/${candidate.module}/persistence/migrations/0000_${candidate.module.replaceAll("-","_")}_proposal.sql`;
      const resolved=path.join(directory,file);if(realpathSync(resolved)!==resolved)throw new Error();
      const sql=readFileSync(resolved,"utf8");
      if(createHash("sha256").update(sql).digest("hex")!==candidate.hash)throw new Error();
      seen.add(candidate.module);
      return Object.freeze({order:index+1,module:candidate.module,table:candidate.table,file,sha256:candidate.hash,sql,dependsOn:candidate.dependsOn});
    }));
  }catch{throw new Error("CANDIDATE_MIGRATION_REVIEW_REQUIRED");}
}
export const MIGRATION_RECOVERY = Object.freeze({
  beforeApply:"Separately approve target, maintenance identity, backup/restore evidence, immutable hashes and grants. Foundation journal must match before candidates run.",
  apply:"Use separate maintenance process; serialize runners; atomically apply reviewed ordered candidates with their own reviewed ledger. Existing CREATE statements are not individually idempotent.",
  repeat:"Skip only when installed ledger hash and full schema verification agree; mismatch or untracked objects stop. Never mask drift with IF NOT EXISTS.",
  rollback:"Rollback the active transaction on failure. After commit disable bindings first; retain tables and audit history. No automatic DROP/down migration or business-data deletion. Recovery requires reviewed backup/forward repair.",
});

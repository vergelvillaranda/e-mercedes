import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/connection";
import { auditLogs, permissions, profiles, rolePermissions, roles, userProgramAssignments } from "@/db/schema";
import type { AuthenticatedUser } from "@/lib/auth/types";
import { assertProgramAccess, resolveContext } from "@/lib/auth/policy";
import type { PermissionKey } from "@/db/catalog";
import { createTupadRepository, type TupadTransaction } from "./repository";
import { createManualSchema, historicalClassification, historicalRecordSchema, listSchema, participationValues, updateManualSchema } from "./validation";
import { sanitizeTupadFailure, TupadPersistenceError, type PersistenceResult } from "./errors";

/** No default DB singleton, environment loader, Server Action or HTTP endpoint.
 * Future binding MUST supply the existing server requireUser (verified getUser),
 * never a client-supplied identity/context. Currently bound ONLY in isolated tests.
 */
export function createTupadPersistenceService(dependencies: {
  db: Database; getVerifiedUser: () => Promise<AuthenticatedUser>;
}) {
  async function authorized<T>(operation: PermissionKey, fn: (tx: TupadTransaction, actor: string) => Promise<T>): Promise<PersistenceResult<T>> {
    try {
      const user = await dependencies.getVerifiedUser();
      if (!z.uuid().safeParse(user?.id).success) throw new TupadPersistenceError("denied");
      const data = await dependencies.db.transaction(async tx => {
        // Share-lock the ACTIVE profile so disable/role reassignment cannot race
        // the write. Grants/assignments are one fresh repeatable-read snapshot;
        // an in-flight operation linearizes here, not at a cached UI decision.
        const [profile] = await tx.select().from(profiles).where(eq(profiles.id,user.id)).for("share");
        const [role] = profile ? await tx.select().from(roles).where(eq(roles.id,profile.roleId)) : [];
        const grants = role ? await tx.select({key:permissions.key}).from(rolePermissions)
          .innerJoin(permissions,eq(rolePermissions.permissionId,permissions.id)).where(eq(rolePermissions.roleId,role.id)) : [];
        const programs = await tx.select({key:userProgramAssignments.programKey}).from(userProgramAssignments).where(eq(userProgramAssignments.userId,user.id));
        const context = resolveContext(user.id,profile ?? null,role ?? null,grants.map(grant=>grant.key),programs.map(program=>program.key));
        assertProgramAccess(context,"TUPAD","tupad.view");
        assertProgramAccess(context,"TUPAD",operation);
        return fn(tx,user.id);
      },{isolationLevel:"repeatable read"});
      return {ok:true,data};
    } catch (error) { return {ok:false,error:sanitizeTupadFailure(error)}; }
  }
  function parse<T>(schema: z.ZodType<T>, input: unknown): T {
    const result=schema.safeParse(input);
    if (!result.success) throw new TupadPersistenceError("validation");
    return result.data;
  }
  async function audit(tx: TupadTransaction, actor: string, action: "CREATE" | "UPDATE" | "IMPORT", id: string, version: number) {
    // No beneficiary values, input dumps, filenames, credentials or SQL errors.
    await tx.insert(auditLogs).values({actorKind:"USER",actorUserId:actor,action,entityType:"tupad_participations",entityId:id,
      metadata:{source:"tupad_persistence",version}});
  }
  return {
    createManual(input: unknown) { return authorized("tupad.create",async(tx,actor)=>{
      const data=parse(createManualSchema,input);
      const record=await createTupadRepository(tx).insert({...participationValues(data.values),status:data.values.status as "Pending"|"Approved"|"Released"|"Completed",
        origin:"MANUAL",submissionId:data.submissionId,createdBy:actor,updatedBy:actor});
      await audit(tx,actor,"CREATE",record.id,record.version);return record;
    }); },
    updateManual(input: unknown) { return authorized("tupad.update",async(tx,actor)=>{
      const data=parse(updateManualSchema,input),repository=createTupadRepository(tx);
      const current=await repository.get(data.id);
      if (!current) throw new TupadPersistenceError("not_found");
      // Historical corrections/import reclassification need their own approved
      // workflow. An ordinary manual editor must not erase source history.
      if(current.origin!=="MANUAL")throw new TupadPersistenceError("review_required");
      const record=await repository.update(data.id,data.expectedVersion,{...participationValues(data.values),
        status:data.values.status as "Pending"|"Approved"|"Released"|"Completed",updatedBy:actor});
      if (!record) throw new TupadPersistenceError("conflict");
      await audit(tx,actor,"UPDATE",record.id,record.version);return record;
    }); },
    // Internal typed import seam, not a spreadsheet uploader/parser or bulk job.
    // Untrusted callers cannot use it through any route; future importer must
    // derive provenance from verified source bytes rather than form controls.
    acceptHistorical(input: unknown) { return authorized("tupad.import",async(tx,actor)=>{
      const data=parse(historicalRecordSchema,input);
      const status=historicalClassification(data.values.totalAmount);
      if(status==="REVIEW_REQUIRED")throw new TupadPersistenceError("review_required");
      if(data.origin==="HISTORICAL_REGISTRY" && [data.values.daysWorked,data.values.dailyWage,data.values.totalAmount].some(Boolean))
        throw new TupadPersistenceError("review_required");
      const record=await createTupadRepository(tx).insert({...participationValues(data.values,data.originalFullName),...data.provenance,
        status,origin:data.origin,createdBy:actor,updatedBy:actor});
      await audit(tx,actor,"IMPORT",record.id,record.version);return record;
    }); },
    get(input: unknown) { return authorized("tupad.view",async tx=>{
      const id=parse(z.uuid(),input),record=await createTupadRepository(tx).get(id);
      if(!record)throw new TupadPersistenceError("not_found");return record;
    }); },
    list(input: unknown) { return authorized("tupad.view",async tx=>createTupadRepository(tx).list(parse(listSchema,input))); },
  };
}

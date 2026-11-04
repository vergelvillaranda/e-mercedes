import "server-only";
import { applicationTable } from "@/db/namespace-sql";
import { sql } from "drizzle-orm";
import type { Database } from "@/db/connection";
import { sanitizeTupadFailure, TupadPersistenceError } from "../persistence/errors";
import { managedContext } from "./service";
import { canManageTupadTrash, trashActionInput, tupadLifecycleEnabled } from "./lifecycle";

export function createTupadLifecycleService(db: Database, getUser: () => Promise<{ id: string }>) {
  return async (action: "archive" | "restore", input: unknown) => {
    try {
      if (!tupadLifecycleEnabled()) throw new TupadPersistenceError("unavailable");
      const parsed = trashActionInput.safeParse(input);
      if (!parsed.success) throw new TupadPersistenceError("validation");
      const actor = await getUser();
      return await db.transaction(async tx => {
        const context = await managedContext(tx, actor.id);
        if (!canManageTupadTrash(context, action)) throw new TupadPersistenceError("denied");
        const [row] = await tx.execute<{ id: string; version: number }>(sql`SELECT * FROM ${applicationTable("tupad_move_applicant")}(${actor.id}::uuid,${parsed.data.id}::uuid,${parsed.data.expectedVersion},${action === "restore"})`);
        if (!row) throw new TupadPersistenceError("conflict");
        return { ok: true as const, data: { id: row.id, version: row.version } };
      }, { isolationLevel: "repeatable read" });
    } catch (error) { return { ok: false as const, error: sanitizeTupadFailure(error) }; }
  };
}

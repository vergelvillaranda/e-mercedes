/** Operator tooling only. No environment loading, target selection, logging,
 * grants, migrations or executor invocation. Caller supplies a verified client. */
import "server-only";
import type postgres from "postgres";
import { Operation1Error, verifyOperation1PrivateBoundary, type Operation1Wire } from "./tupad-operation1";

export class Operation1GrantPreflightError extends Error {
  readonly code = "GRANTS_UNVERIFIED";
  constructor() { super("Operation 1 grant inspection could not be verified. Stop for review; no automatic retry."); }
}

export async function verifyOperation1GrantPreflight(client: postgres.Sql, owner: string) {
  try {
    if (!/^[a-z][a-z0-9_]{1,62}$/.test(owner)) throw new Operation1GrantPreflightError();
    await client.begin("READ ONLY", async transaction => {
      const [identity] = await transaction`SELECT current_user AS role,session_user AS login,current_setting('transaction_read_only') AS readonly`;
      if (identity?.role !== owner || identity?.login !== owner || identity?.readonly !== "on") throw new Operation1GrantPreflightError();
      const wire: Operation1Wire = { async query(text, parameters = []) {
        const rows = await transaction.unsafe(text, [...parameters]);
        return { rows: Array.from(rows), command: rows.command };
      } };
      // One query implementation: explicit $1::text[] and the fixed array-literal
      // value used by the executor. No untyped JS arrays or catalog-type fetching.
      await verifyOperation1PrivateBoundary(wire, owner);
    });
    return { status: "verified" as const, readOnly: true as const };
  } catch (error) {
    if (error instanceof Operation1Error) throw error;
    // Missing catalog access, query/type/network errors and unknown results must
    // never become a successful grant verdict or expose raw driver diagnostics.
    throw new Operation1GrantPreflightError();
  }
}

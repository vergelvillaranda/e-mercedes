import "server-only";
import { sql, type SQLWrapper } from "drizzle-orm";
import { applicationTable } from "@/db/namespace-sql";

// Activate only after the separately approved migration and restricted grants.
export function spesLifecycleEnabled(){return process.env.SPES_LIFECYCLE_ENABLED==="true";}
export function activeSpesRecord(id:SQLWrapper){return spesLifecycleEnabled()?sql`NOT EXISTS(SELECT 1 FROM ${applicationTable("spes_applicant_trash")} t WHERE t.record_id=${id} AND t.restored_at IS NULL)`:sql`true`;}

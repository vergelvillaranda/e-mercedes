import { sql } from "drizzle-orm";
import { check, index, inet, jsonb, text, uuid } from "drizzle-orm/pg-core";
import type { AuditAction } from "../catalog";
import { appSchema, createdAt } from "./common";
import { profiles } from "./profiles";

// Future writers MUST allowlist fields: NEVER tokens/passwords/keys/credentials.
// Minimize personal data. JSONB is not permission to copy whole input objects.
type AuditValues = Record<string, unknown>;

export const auditLogs = appSchema.table(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorKind: text("actor_kind").$type<"USER" | "SYSTEM">().notNull(),
    actorUserId: uuid("actor_user_id").references(() => profiles.id, {
      onDelete: "restrict",
    }),
    action: text("action").$type<AuditAction>().notNull(),
    entityType: text("entity_type").notNull(),
    // Polymorphic reference; text also supports future batch/report identifiers.
    entityId: text("entity_id"),
    oldValues: jsonb("old_values").$type<AuditValues>(),
    newValues: jsonb("new_values").$type<AuditValues>(),
    metadata: jsonb("metadata").$type<AuditValues>().default({}).notNull(),
    ipAddress: inet("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      "audit_logs_actor_consistent",
      sql`(${table.actorKind} = 'USER' AND ${table.actorUserId} IS NOT NULL) OR (${table.actorKind} = 'SYSTEM' AND ${table.actorUserId} IS NULL)`,
    ),
    check(
      "audit_logs_action_format",
      sql`${table.action} ~ '^[A-Z][A-Z0-9_]*$'`,
    ),
    check(
      "audit_logs_entity_type_format",
      sql`${table.entityType} ~ '^[a-z][a-z0-9_]*$'`,
    ),
    check(
      "audit_logs_entity_id_nonempty",
      sql`${table.entityId} IS NULL OR btrim(${table.entityId}) <> ''`,
    ),
    index("audit_logs_created_at_idx").on(table.createdAt.desc()),
    index("audit_logs_actor_created_idx").on(
      table.actorUserId,
      table.createdAt.desc(),
    ),
    index("audit_logs_entity_created_idx").on(
      table.entityType,
      table.entityId,
      table.createdAt.desc(),
    ),
  ],
);

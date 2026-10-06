CREATE SCHEMA "app";
--> statement-breakpoint
CREATE TYPE "app"."account_status" AS ENUM('ACTIVE', 'DISABLED');--> statement-breakpoint
CREATE TABLE "app"."audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"old_values" jsonb,
	"new_values" jsonb,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ip_address" "inet",
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_logs_actor_consistent" CHECK (("app"."audit_logs"."actor_kind" = 'USER' AND "app"."audit_logs"."actor_user_id" IS NOT NULL) OR ("app"."audit_logs"."actor_kind" = 'SYSTEM' AND "app"."audit_logs"."actor_user_id" IS NULL)),
	CONSTRAINT "audit_logs_action_format" CHECK ("app"."audit_logs"."action" ~ '^[A-Z][A-Z0-9_]*$'),
	CONSTRAINT "audit_logs_entity_type_format" CHECK ("app"."audit_logs"."entity_type" ~ '^[a-z][a-z0-9_]*$'),
	CONSTRAINT "audit_logs_entity_id_nonempty" CHECK ("app"."audit_logs"."entity_id" IS NULL OR btrim("app"."audit_logs"."entity_id") <> '')
);
--> statement-breakpoint
CREATE TABLE "app"."permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "permissions_key_unique" UNIQUE("key"),
	CONSTRAINT "permissions_key_format" CHECK ("app"."permissions"."key" ~ '^[a-z][a-z0-9_]*[.][a-z][a-z0-9_]*$')
);
--> statement-breakpoint
CREATE TABLE "app"."positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "positions_key_unique" UNIQUE("key"),
	CONSTRAINT "positions_key_format" CHECK ("app"."positions"."key" ~ '^[A-Z][A-Z0-9_]*$'),
	CONSTRAINT "positions_name_nonempty" CHECK (btrim("app"."positions"."name") <> '')
);
--> statement-breakpoint
CREATE TABLE "app"."profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"full_name" text NOT NULL,
	"username" varchar(64) NOT NULL,
	"position_id" uuid,
	"role_id" uuid NOT NULL,
	"account_status" "app"."account_status" DEFAULT 'DISABLED' NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_username_unique" UNIQUE("username"),
	CONSTRAINT "profiles_username_canonical" CHECK ("app"."profiles"."username" ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
	CONSTRAINT "profiles_full_name_nonempty" CHECK (btrim("app"."profiles"."full_name") <> '')
);
--> statement-breakpoint
CREATE TABLE "app"."role_permissions" (
	"role_id" uuid NOT NULL,
	"permission_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_permissions_pk" PRIMARY KEY("role_id","permission_id")
);
--> statement-breakpoint
CREATE TABLE "app"."roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"is_system" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_key_unique" UNIQUE("key"),
	CONSTRAINT "roles_key_format" CHECK ("app"."roles"."key" ~ '^[A-Z][A-Z0-9_]*$'),
	CONSTRAINT "roles_name_nonempty" CHECK (btrim("app"."roles"."name") <> '')
);
--> statement-breakpoint
CREATE TABLE "app"."user_program_assignments" (
	"user_id" uuid NOT NULL,
	"program_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_program_assignments_pk" PRIMARY KEY("user_id","program_key"),
	CONSTRAINT "user_program_assignments_program_key" CHECK ("app"."user_program_assignments"."program_key" IN ('TUPAD', 'SPES', 'LIVELIHOOD', 'OFW', 'TESDA', 'JOB_SEEKERS', 'JOB_REFERRALS', 'CDSP', 'GIP', 'ARTA'))
);
--> statement-breakpoint
ALTER TABLE "app"."audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_profiles_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "app"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."profiles" ADD CONSTRAINT "profiles_id_users_id_fk" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."profiles" ADD CONSTRAINT "profiles_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "app"."positions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."profiles" ADD CONSTRAINT "profiles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "app"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."role_permissions" ADD CONSTRAINT "role_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "app"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."role_permissions" ADD CONSTRAINT "role_permissions_permission_id_permissions_id_fk" FOREIGN KEY ("permission_id") REFERENCES "app"."permissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."user_program_assignments" ADD CONSTRAINT "user_program_assignments_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_created_at_idx" ON "app"."audit_logs" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_actor_created_idx" ON "app"."audit_logs" USING btree ("actor_user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_entity_created_idx" ON "app"."audit_logs" USING btree ("entity_type","entity_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "profiles_role_id_idx" ON "app"."profiles" USING btree ("role_id");--> statement-breakpoint
CREATE INDEX "profiles_position_id_idx" ON "app"."profiles" USING btree ("position_id");--> statement-breakpoint
CREATE INDEX "role_permissions_permission_id_idx" ON "app"."role_permissions" USING btree ("permission_id");--> statement-breakpoint
CREATE INDEX "user_program_assignments_program_user_idx" ON "app"."user_program_assignments" USING btree ("program_key","user_id");
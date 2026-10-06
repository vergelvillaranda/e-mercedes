-- Integrity/security infrastructure not modeled by Drizzle's snapshots.
-- Application tables remain private; no speculative RLS policies are created.
CREATE FUNCTION "app"."touch_updated_at"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "profiles_touch_updated_at" BEFORE UPDATE ON "app"."profiles"
FOR EACH ROW EXECUTE FUNCTION "app"."touch_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "roles_touch_updated_at" BEFORE UPDATE ON "app"."roles"
FOR EACH ROW EXECUTE FUNCTION "app"."touch_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "permissions_touch_updated_at" BEFORE UPDATE ON "app"."permissions"
FOR EACH ROW EXECUTE FUNCTION "app"."touch_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "positions_touch_updated_at" BEFORE UPDATE ON "app"."positions"
FOR EACH ROW EXECUTE FUNCTION "app"."touch_updated_at"();
--> statement-breakpoint
CREATE FUNCTION "app"."reject_audit_mutation"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Audit events are append-only' USING ERRCODE = '42501';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "audit_logs_append_only" BEFORE UPDATE OR DELETE ON "app"."audit_logs"
FOR EACH ROW EXECUTE FUNCTION "app"."reject_audit_mutation"();
--> statement-breakpoint
CREATE TRIGGER "audit_logs_no_truncate" BEFORE TRUNCATE ON "app"."audit_logs"
FOR EACH STATEMENT EXECUTE FUNCTION "app"."reject_audit_mutation"();
--> statement-breakpoint
CREATE FUNCTION "app"."protect_system_roles"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_system THEN
      RAISE EXCEPTION 'System roles cannot be deleted' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.is_system AND (
    NEW.id IS DISTINCT FROM OLD.id OR
    NEW.key IS DISTINCT FROM OLD.key OR
    NEW.is_system IS DISTINCT FROM OLD.is_system
  ) THEN
    RAISE EXCEPTION 'System role identity cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "roles_protect_system" BEFORE UPDATE OR DELETE ON "app"."roles"
FOR EACH ROW EXECUTE FUNCTION "app"."protect_system_roles"();
--> statement-breakpoint
CREATE FUNCTION "app"."reject_role_truncate"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Role definitions cannot be truncated' USING ERRCODE = '42501';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "roles_no_truncate" BEFORE TRUNCATE ON "app"."roles"
FOR EACH STATEMENT EXECUTE FUNCTION "app"."reject_role_truncate"();
--> statement-breakpoint
REVOKE ALL ON SCHEMA "app", "drizzle" FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA "app", "drizzle" FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA "app" FROM PUBLIC;
--> statement-breakpoint
-- Avoid assumptions about browser roles on non-hosted Supabase installations.
-- Do not alter Supabase-wide defaults. Future migrations must explicitly revoke
-- grants on new objects: per-schema defaults cannot undo global default grants.
DO $$
DECLARE
  role_name text;
BEGIN
  FOR role_name IN
    SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon', 'authenticated', 'service_role')
  LOOP
    EXECUTE format('REVOKE ALL ON SCHEMA app, drizzle FROM %I', role_name);
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA app, drizzle FROM %I', role_name);
    EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM %I', role_name);
  END LOOP;
END;
$$;

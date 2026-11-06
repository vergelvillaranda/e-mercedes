BEGIN;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='app_staging') OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='epeso_tupad_staging_runtime') THEN
  RAISE EXCEPTION 'Verified isolated staging setup is required';
 END IF;
END $$;
-- Staging only. Apply explicitly; never run against the Production app schema.
-- No eligibility, allowance calculation, historical import or transition policy.
CREATE TYPE app_staging.spes_status AS ENUM ('Applied','Endorsed','Deployed','Completed');
CREATE TABLE app_staging.spes_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  student_name varchar(240) NOT NULL,
  school varchar(240), assigned_employer varchar(240), allowance numeric,
  application_status app_staging.spes_status NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES app_staging.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES app_staging.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT spes_submission_unique UNIQUE (submission_id),
  CONSTRAINT spes_student_name_nonempty CHECK (btrim(student_name) <> ''),
  CONSTRAINT spes_allowance_check CHECK
    (allowance >= 0 AND allowance <= 999999999999.99 AND scale(allowance) <= 2),
  CONSTRAINT spes_version_check CHECK (version > 0)
);
CREATE INDEX spes_created_id_idx ON app_staging.spes_applications(created_at,id);
CREATE INDEX spes_status_created_id_idx ON app_staging.spes_applications(application_status,created_at,id);
CREATE FUNCTION app_staging.guard_spes_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id,NEW.submission_id,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.submission_id,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Immutable SPES identity' USING ERRCODE = '42501';
  END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER spes_guard_update BEFORE UPDATE ON app_staging.spes_applications
FOR EACH ROW EXECUTE FUNCTION app_staging.guard_spes_update();
REVOKE ALL ON TABLE app_staging.spes_applications FROM PUBLIC;
REVOKE ALL ON TYPE app_staging.spes_status FROM PUBLIC;
REVOKE ALL ON FUNCTION app_staging.guard_spes_update() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app_staging.spes_applications FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON TYPE app_staging.spes_status FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app_staging.guard_spes_update() FROM %I',api_role);
  END LOOP;
END;
$$;
-- Runtime column grants are fixture-only; no hosted role or PUBLIC/TEMP changes.

GRANT USAGE ON TYPE app_staging.spes_status TO epeso_tupad_staging_runtime;
GRANT SELECT(id,student_name,school,assigned_employer,allowance,application_status,version,created_at) ON app_staging.spes_applications TO epeso_tupad_staging_runtime;
GRANT INSERT(id,submission_id,student_name,school,assigned_employer,allowance,application_status,version,created_by,updated_by,created_at,updated_at) ON app_staging.spes_applications TO epeso_tupad_staging_runtime;
GRANT UPDATE(student_name,school,assigned_employer,allowance,application_status,updated_by) ON app_staging.spes_applications TO epeso_tupad_staging_runtime;
-- Add SPES only to the existing synthetic staging operator, never a real staff profile.
INSERT INTO app_staging.user_program_assignments(user_id,program_key)
 SELECT id,'SPES' FROM app_staging.profiles WHERE full_name='Synthetic staging admin' AND username='staging_qa_admin' AND account_status='ACTIVE'
 ON CONFLICT DO NOTHING;
COMMIT;

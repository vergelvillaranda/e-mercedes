-- CANDIDATE ONLY; outside the active Drizzle journal. Disposable fixture only.
-- No eligibility, allowance calculation, historical import or transition policy.
CREATE TYPE app.spes_status AS ENUM ('Applied','Endorsed','Deployed','Completed');
CREATE TABLE app.spes_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  student_name varchar(240) NOT NULL,
  school varchar(240), assigned_employer varchar(240), allowance numeric,
  application_status app.spes_status NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT spes_submission_unique UNIQUE (submission_id),
  CONSTRAINT spes_student_name_nonempty CHECK (btrim(student_name) <> ''),
  CONSTRAINT spes_allowance_check CHECK
    (allowance >= 0 AND allowance <= 999999999999.99 AND scale(allowance) <= 2),
  CONSTRAINT spes_version_check CHECK (version > 0)
);
CREATE INDEX spes_created_id_idx ON app.spes_applications(created_at,id);
CREATE INDEX spes_status_created_id_idx ON app.spes_applications(application_status,created_at,id);
CREATE FUNCTION app.guard_spes_update() RETURNS trigger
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
CREATE TRIGGER spes_guard_update BEFORE UPDATE ON app.spes_applications
FOR EACH ROW EXECUTE FUNCTION app.guard_spes_update();
REVOKE ALL ON TABLE app.spes_applications FROM PUBLIC;
REVOKE ALL ON TYPE app.spes_status FROM PUBLIC;
REVOKE ALL ON FUNCTION app.guard_spes_update() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.spes_applications FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON TYPE app.spes_status FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_spes_update() FROM %I',api_role);
  END LOOP;
END;
$$;
-- Runtime column grants are fixture-only; no hosted role or PUBLIC/TEMP changes.

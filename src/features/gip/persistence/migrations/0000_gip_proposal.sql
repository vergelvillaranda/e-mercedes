-- CANDIDATE ONLY; outside the active Drizzle journal. Disposable fixture only.
-- No eligibility, allowance calculation, historical import or transition policy.
CREATE TYPE app.gip_status AS ENUM ('Onboarding','Active','Completed');
CREATE TABLE app.gip_internships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  intern_name varchar(240) NOT NULL,
  assigned_office varchar(240), start_date date, monthly_allowance numeric,
  status app.gip_status NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gip_submission_unique UNIQUE (submission_id),
  CONSTRAINT gip_intern_name_nonempty CHECK (btrim(intern_name) <> ''),
  CONSTRAINT gip_monthly_allowance_check CHECK
    (monthly_allowance >= 0 AND monthly_allowance <= 999999999999.99 AND scale(monthly_allowance) <= 2),
  CONSTRAINT gip_start_date_check CHECK (start_date >= DATE '0001-01-01' AND start_date <= DATE '9999-12-31'),
  CONSTRAINT gip_version_check CHECK (version > 0)
);
CREATE INDEX gip_created_id_idx ON app.gip_internships(created_at,id);
CREATE INDEX gip_status_created_id_idx ON app.gip_internships(status,created_at,id);
CREATE FUNCTION app.guard_gip_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id,NEW.submission_id,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.submission_id,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Immutable GIP identity' USING ERRCODE = '42501';
  END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER gip_guard_update BEFORE UPDATE ON app.gip_internships
FOR EACH ROW EXECUTE FUNCTION app.guard_gip_update();
REVOKE ALL ON TABLE app.gip_internships FROM PUBLIC;
REVOKE ALL ON TYPE app.gip_status FROM PUBLIC;
REVOKE ALL ON FUNCTION app.guard_gip_update() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.gip_internships FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON TYPE app.gip_status FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_gip_update() FROM %I',api_role);
  END LOOP;
END;
$$;
-- Runtime column grants are fixture-only; no hosted role or PUBLIC/TEMP changes.

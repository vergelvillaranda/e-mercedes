-- CANDIDATE ONLY; outside the active Drizzle journal. Disposable fixture only.
-- Stable UUID record identity; no matching, referral linkage or placement policy.
CREATE TYPE app.job_seekers_status AS ENUM ('Registered','Referred','Placed','Inactive');
CREATE TABLE app.job_seekers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  full_name varchar(240) NOT NULL,
  skill_field varchar(240), date_registered date, contact varchar(80),
  status app.job_seekers_status NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_seekers_submission_unique UNIQUE (submission_id),
  CONSTRAINT job_seekers_full_name_nonempty CHECK (btrim(full_name) <> ''),
  CONSTRAINT job_seekers_date_registered_check CHECK (date_registered >= DATE '0001-01-01' AND date_registered <= DATE '9999-12-31'),
  CONSTRAINT job_seekers_version_check CHECK (version > 0)
);
CREATE INDEX job_seekers_created_id_idx ON app.job_seekers(created_at,id);
CREATE INDEX job_seekers_status_created_id_idx ON app.job_seekers(status,created_at,id);
CREATE FUNCTION app.guard_job_seekers_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id,NEW.submission_id,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.submission_id,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Immutable job-seeker identity' USING ERRCODE = '42501';
  END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER job_seekers_guard_update BEFORE UPDATE ON app.job_seekers
FOR EACH ROW EXECUTE FUNCTION app.guard_job_seekers_update();
REVOKE ALL ON TABLE app.job_seekers FROM PUBLIC;
REVOKE ALL ON TYPE app.job_seekers_status FROM PUBLIC;
REVOKE ALL ON FUNCTION app.guard_job_seekers_update() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.job_seekers FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON TYPE app.job_seekers_status FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_job_seekers_update() FROM %I',api_role);
  END LOOP;
END;
$$;
-- Runtime column grants are fixture-only; no hosted role or PUBLIC/TEMP changes.

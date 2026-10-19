-- CANDIDATE ONLY; outside the active Drizzle journal. Disposable fixture only.
-- Requires the Job Seekers candidate first. Optional link, no matching or hiring inference.
CREATE TYPE app.job_referrals_status AS ENUM ('Issued','Interviewed','Hired','Not Hired');
CREATE TABLE app.job_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  applicant_name varchar(240) NOT NULL,
  employer varchar(240), date_issued date, position varchar(240),
  status app.job_referrals_status NOT NULL,
  job_seeker_id uuid REFERENCES app.job_seekers(id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_referrals_submission_unique UNIQUE (submission_id),
  CONSTRAINT job_referrals_applicant_name_nonempty CHECK (btrim(applicant_name) <> ''),
  CONSTRAINT job_referrals_date_issued_check CHECK (date_issued >= DATE '0001-01-01' AND date_issued <= DATE '9999-12-31'),
  CONSTRAINT job_referrals_version_check CHECK (version > 0)
);
CREATE INDEX job_referrals_created_id_idx ON app.job_referrals(created_at,id);
CREATE INDEX job_referrals_status_created_id_idx ON app.job_referrals(status,created_at,id);
CREATE INDEX job_referrals_job_seeker_idx ON app.job_referrals(job_seeker_id);
CREATE FUNCTION app.guard_job_referrals_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id,NEW.submission_id,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.submission_id,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Immutable job-referral identity' USING ERRCODE = '42501';
  END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER job_referrals_guard_update BEFORE UPDATE ON app.job_referrals
FOR EACH ROW EXECUTE FUNCTION app.guard_job_referrals_update();
REVOKE ALL ON TABLE app.job_referrals FROM PUBLIC;
REVOKE ALL ON TYPE app.job_referrals_status FROM PUBLIC;
REVOKE ALL ON FUNCTION app.guard_job_referrals_update() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.job_referrals FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON TYPE app.job_referrals_status FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_job_referrals_update() FROM %I',api_role);
  END LOOP;
END;
$$;
-- Runtime column grants are fixture-only; no hosted role or PUBLIC/TEMP changes.

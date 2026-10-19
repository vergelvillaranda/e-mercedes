-- CANDIDATE ONLY; outside the active Drizzle journal. Disposable fixture only.
-- No eligibility, assistance calculation, historical import or transition policy.
CREATE TYPE app.livelihood_status AS ENUM ('Pending','Needs Review','Approved','Released');
CREATE TABLE app.livelihood_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  applicant_name varchar(240) NOT NULL,
  project_type varchar(240), date_filed date, assistance_amount numeric,
  status app.livelihood_status NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT livelihood_submission_unique UNIQUE (submission_id),
  CONSTRAINT livelihood_applicant_name_nonempty CHECK (btrim(applicant_name) <> ''),
  CONSTRAINT livelihood_assistance_amount_check CHECK
    (assistance_amount >= 0 AND assistance_amount <= 999999999999.99 AND scale(assistance_amount) <= 2),
  CONSTRAINT livelihood_date_filed_check CHECK (date_filed >= DATE '0001-01-01' AND date_filed <= DATE '9999-12-31'),
  CONSTRAINT livelihood_version_check CHECK (version > 0)
);
CREATE INDEX livelihood_created_id_idx ON app.livelihood_applications(created_at,id);
CREATE INDEX livelihood_status_created_id_idx ON app.livelihood_applications(status,created_at,id);
CREATE FUNCTION app.guard_livelihood_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id,NEW.submission_id,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.submission_id,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Immutable Livelihood identity' USING ERRCODE = '42501';
  END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER livelihood_guard_update BEFORE UPDATE ON app.livelihood_applications
FOR EACH ROW EXECUTE FUNCTION app.guard_livelihood_update();
REVOKE ALL ON TABLE app.livelihood_applications FROM PUBLIC;
REVOKE ALL ON TYPE app.livelihood_status FROM PUBLIC;
REVOKE ALL ON FUNCTION app.guard_livelihood_update() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.livelihood_applications FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON TYPE app.livelihood_status FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_livelihood_update() FROM %I',api_role);
  END LOOP;
END;
$$;
-- Runtime column grants are fixture-only; no hosted role or PUBLIC/TEMP changes.

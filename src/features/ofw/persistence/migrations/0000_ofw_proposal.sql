-- CANDIDATE ONLY; outside the active Drizzle journal. Disposable fixture only.
-- No eligibility, licensing/immigration verification or transition policy.
CREATE TYPE app.ofw_status AS ENUM ('Pre-departure','Documentation','Deployed','Returned');
CREATE TABLE app.ofw_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  applicant_name varchar(240) NOT NULL,
  destination_country varchar(240), recruitment_agency varchar(240), contact varchar(80),
  status app.ofw_status NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ofw_submission_unique UNIQUE (submission_id),
  CONSTRAINT ofw_applicant_name_nonempty CHECK (btrim(applicant_name) <> ''),
  CONSTRAINT ofw_version_check CHECK (version > 0)
);
CREATE INDEX ofw_created_id_idx ON app.ofw_applications(created_at,id);
CREATE INDEX ofw_status_created_id_idx ON app.ofw_applications(status,created_at,id);
CREATE FUNCTION app.guard_ofw_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id,NEW.submission_id,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.submission_id,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Immutable OFW identity' USING ERRCODE = '42501';
  END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER ofw_guard_update BEFORE UPDATE ON app.ofw_applications
FOR EACH ROW EXECUTE FUNCTION app.guard_ofw_update();
REVOKE ALL ON TABLE app.ofw_applications FROM PUBLIC;
REVOKE ALL ON TYPE app.ofw_status FROM PUBLIC;
REVOKE ALL ON FUNCTION app.guard_ofw_update() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.ofw_applications FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON TYPE app.ofw_status FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_ofw_update() FROM %I',api_role);
  END LOOP;
END;
$$;
-- Runtime column grants are fixture-only; no hosted role or PUBLIC/TEMP changes.

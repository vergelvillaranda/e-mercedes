-- CANDIDATE ONLY; outside the active Drizzle journal. Disposable fixture only.
-- No attendance/calendar, eligibility, certification or external verification policy.
CREATE TYPE app.tesda_status AS ENUM ('Enrolled','Ongoing','Completed','Certified');
CREATE TABLE app.tesda_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  trainee_name varchar(240) NOT NULL,
  course varchar(240), training_provider varchar(240), schedule varchar(240),
  status app.tesda_status NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tesda_submission_unique UNIQUE (submission_id),
  CONSTRAINT tesda_trainee_name_nonempty CHECK (btrim(trainee_name) <> ''),
  CONSTRAINT tesda_version_check CHECK (version > 0)
);
CREATE INDEX tesda_created_id_idx ON app.tesda_applications(created_at,id);
CREATE INDEX tesda_status_created_id_idx ON app.tesda_applications(status,created_at,id);
CREATE FUNCTION app.guard_tesda_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id,NEW.submission_id,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.submission_id,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Immutable TESDA identity' USING ERRCODE = '42501';
  END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER tesda_guard_update BEFORE UPDATE ON app.tesda_applications
FOR EACH ROW EXECUTE FUNCTION app.guard_tesda_update();
REVOKE ALL ON TABLE app.tesda_applications FROM PUBLIC;
REVOKE ALL ON TYPE app.tesda_status FROM PUBLIC;
REVOKE ALL ON FUNCTION app.guard_tesda_update() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.tesda_applications FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON TYPE app.tesda_status FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_tesda_update() FROM %I',api_role);
  END LOOP;
END;
$$;
-- Runtime column grants are fixture-only; no hosted role or PUBLIC/TEMP changes.

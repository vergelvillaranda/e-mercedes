-- CANDIDATE ONLY; outside the active Drizzle journal. Disposable fixture only.
-- No eligibility, budget calculation, historical import or transition policy.
CREATE TYPE app.cdsp_status AS ENUM ('Proposed','Approved','Ongoing','Completed');
CREATE TABLE app.cdsp_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  beneficiary_group varchar(240) NOT NULL,
  activity varchar(240), activity_date date, budget numeric,
  status app.cdsp_status NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cdsp_submission_unique UNIQUE (submission_id),
  CONSTRAINT cdsp_beneficiary_group_nonempty CHECK (btrim(beneficiary_group) <> ''),
  CONSTRAINT cdsp_budget_check CHECK
    (budget >= 0 AND budget <= 999999999999.99 AND scale(budget) <= 2),
  CONSTRAINT cdsp_activity_date_check CHECK (activity_date >= DATE '0001-01-01' AND activity_date <= DATE '9999-12-31'),
  CONSTRAINT cdsp_version_check CHECK (version > 0)
);
CREATE INDEX cdsp_created_id_idx ON app.cdsp_activities(created_at,id);
CREATE INDEX cdsp_status_created_id_idx ON app.cdsp_activities(status,created_at,id);
CREATE FUNCTION app.guard_cdsp_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id,NEW.submission_id,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.submission_id,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Immutable CDSP identity' USING ERRCODE = '42501';
  END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER cdsp_guard_update BEFORE UPDATE ON app.cdsp_activities
FOR EACH ROW EXECUTE FUNCTION app.guard_cdsp_update();
REVOKE ALL ON TABLE app.cdsp_activities FROM PUBLIC;
REVOKE ALL ON TYPE app.cdsp_status FROM PUBLIC;
REVOKE ALL ON FUNCTION app.guard_cdsp_update() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.cdsp_activities FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON TYPE app.cdsp_status FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_cdsp_update() FROM %I',api_role);
  END LOOP;
END;
$$;
-- Runtime column grants are fixture-only; no hosted role or PUBLIC/TEMP changes.

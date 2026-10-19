-- CANDIDATE ONLY; outside the active Drizzle journal. Disposable fixture only.
-- No compliance formula, statutory deadline, calendar or transition policy.
CREATE TYPE app.arta_status AS ENUM ('Compliant','Delayed','Under Review');
CREATE TABLE app.arta_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  service_transaction varchar(240) NOT NULL,
  target_processing_days integer, actual_days integer, reporting_month varchar(7),
  status app.arta_status NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT arta_submission_unique UNIQUE (submission_id),
  CONSTRAINT arta_service_transaction_nonempty CHECK (btrim(service_transaction) <> ''),
  CONSTRAINT arta_target_processing_days_check CHECK (target_processing_days >= 0),
  CONSTRAINT arta_actual_days_check CHECK (actual_days >= 0),
  CONSTRAINT arta_reporting_month_check CHECK (reporting_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' AND left(reporting_month,4) <> '0000'),
  CONSTRAINT arta_version_check CHECK (version > 0)
);
CREATE INDEX arta_created_id_idx ON app.arta_records(created_at,id);
CREATE INDEX arta_status_created_id_idx ON app.arta_records(status,created_at,id);
CREATE FUNCTION app.guard_arta_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id,NEW.submission_id,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.submission_id,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Immutable ARTA identity' USING ERRCODE = '42501';
  END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER arta_guard_update BEFORE UPDATE ON app.arta_records
FOR EACH ROW EXECUTE FUNCTION app.guard_arta_update();
REVOKE ALL ON TABLE app.arta_records FROM PUBLIC;
REVOKE ALL ON TYPE app.arta_status FROM PUBLIC;
REVOKE ALL ON FUNCTION app.guard_arta_update() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.arta_records FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON TYPE app.arta_status FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_arta_update() FROM %I',api_role);
  END LOOP;
END;
$$;
-- Runtime column grants are fixture-only; no hosted role or PUBLIC/TEMP changes.

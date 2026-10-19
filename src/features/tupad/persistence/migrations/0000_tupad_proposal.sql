-- CANDIDATE ONLY. Outside drizzle/ and its journal; no live migration approved.
-- Apply ONLY to a positively identified disposable fixture, in one transaction.
-- All length, days, precision and manual requiredness limits need owner approval.
CREATE TYPE app.tupad_status AS ENUM ('Pending', 'Approved', 'Released', 'Completed');
CREATE TABLE app.tupad_participations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origin varchar(32) NOT NULL,
  submission_id uuid,
  tupad_id varchar(120), full_name varchar(500),
  first_name varchar(120), middle_name varchar(120), last_name varchar(120), extension_name varchar(120),
  sex varchar(120), birthdate date, contact varchar(80),
  street varchar(240), barangay varchar(120), municipality varchar(120), province varchar(120),
  batch_period varchar(120), status app.tupad_status NOT NULL,
  days_worked integer, daily_wage numeric, total_amount numeric,
  source_file varchar(240), source_sheet varchar(240), source_row integer,
  source_artifact_sha256 varchar(64), import_run_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tupad_submission_unique UNIQUE (submission_id),
  CONSTRAINT tupad_source_row_unique UNIQUE (source_artifact_sha256, source_sheet, source_row),
  CONSTRAINT tupad_origin_check CHECK (origin IN ('MANUAL','HISTORICAL_REGISTRY','HISTORICAL_PAYROLL')),
  CONSTRAINT tupad_provenance_check CHECK (
    (origin = 'MANUAL' AND submission_id IS NOT NULL AND num_nonnulls(source_file,source_sheet,source_row,source_artifact_sha256,import_run_id) = 0)
    OR (origin <> 'MANUAL' AND submission_id IS NULL AND source_file IS NOT NULL AND btrim(source_file) <> ''
      AND source_sheet IS NOT NULL AND btrim(source_sheet) <> '' AND source_row IS NOT NULL AND source_row > 0
      AND source_artifact_sha256 IS NOT NULL AND source_artifact_sha256 ~ '^[a-f0-9]{64}$' AND import_run_id IS NOT NULL)
  ),
  CONSTRAINT tupad_days_check CHECK (days_worked BETWEEN 0 AND 999999),
  -- No implicit typmod rounding: an excess scale is a violation, not a new value.
  CONSTRAINT tupad_daily_wage_check CHECK (daily_wage >= 0 AND daily_wage <= 999999999999.99 AND scale(daily_wage) <= 2),
  CONSTRAINT tupad_total_amount_check CHECK (total_amount >= 0 AND total_amount <= 999999999999.99 AND scale(total_amount) <= 2),
  CONSTRAINT tupad_version_check CHECK (version > 0),
  CONSTRAINT tupad_registry_no_payroll CHECK (origin <> 'HISTORICAL_REGISTRY' OR (days_worked IS NULL AND daily_wage IS NULL AND total_amount IS NULL)),
  CONSTRAINT tupad_historical_status CHECK (origin = 'MANUAL' OR ((total_amount IS NULL AND status = 'Pending') OR (total_amount IS NOT NULL AND total_amount > 0 AND status = 'Released')))
);
CREATE INDEX tupad_created_id_idx ON app.tupad_participations(created_at,id);
CREATE INDEX tupad_status_created_id_idx ON app.tupad_participations(status,created_at,id);
CREATE INDEX tupad_id_batch_idx ON app.tupad_participations(tupad_id,batch_period);

CREATE FUNCTION app.guard_tupad_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id, NEW.origin, NEW.submission_id, NEW.source_file, NEW.source_sheet,
    NEW.source_row, NEW.source_artifact_sha256, NEW.import_run_id, NEW.created_by, NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id, OLD.origin, OLD.submission_id, OLD.source_file, OLD.source_sheet,
    OLD.source_row, OLD.source_artifact_sha256, OLD.import_run_id, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'Immutable TUPAD identity or provenance' USING ERRCODE = '42501';
  END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE TRIGGER tupad_guard_update BEFORE UPDATE ON app.tupad_participations
FOR EACH ROW EXECUTE FUNCTION app.guard_tupad_update();

REVOKE ALL ON TABLE app.tupad_participations FROM PUBLIC;
REVOKE ALL ON FUNCTION app.guard_tupad_update() FROM PUBLIC;
REVOKE ALL ON TYPE app.tupad_status FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.tupad_participations FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_tupad_update() FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON TYPE app.tupad_status FROM %I', api_role);
  END LOOP;
END;
$$;
-- No runtime grants here: exact generated-query column rights are tested in the
-- isolated harness. Live role naming, PUBLIC/TEMP and cutover require approval.

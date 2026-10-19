-- T3 ADDITIVE CANDIDATE ONLY. Requires foundation + 0000_tupad_proposal.sql.
-- Not in the active journal. Never run automatically by the hosted runtime.
CREATE TABLE app.tupad_people (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), first_name varchar(120), middle_name varchar(120), last_name varchar(120), extension_name varchar(120),
 sex varchar(120), birthdate date, contact varchar(80), street varchar(240), barangay varchar(120), municipality varchar(120), province varchar(120), dependent varchar(2048),
 created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tupad_people_name_idx ON app.tupad_people(last_name,first_name);
CREATE TABLE app.tupad_batches (
 id uuid PRIMARY KEY, year integer NOT NULL CHECK(year BETWEEN 1900 AND 9999), label varchar(120) NOT NULL,
 official_batch_number varchar(120), source_file varchar(240) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT tupad_batch_year_identity UNIQUE(id,year)
);
CREATE TABLE app.tupad_creator_authorizations (
 user_id uuid PRIMARY KEY REFERENCES app.profiles(id) ON DELETE CASCADE,
 program_key text NOT NULL DEFAULT 'TUPAD' CHECK(program_key='TUPAD'),
 granted_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(user_id,program_key) REFERENCES app.user_program_assignments(user_id,program_key) ON DELETE CASCADE
);
CREATE TABLE app.tupad_import_runs (
 id uuid PRIMARY KEY, manifest_digest varchar(64) NOT NULL UNIQUE CHECK(manifest_digest ~ '^[a-f0-9]{64}$'),
 records integer NOT NULL CHECK(records>=0), warnings integer NOT NULL CHECK(warnings>=0 AND warnings<=records),
 actor_id uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app.tupad_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), person_id uuid NOT NULL REFERENCES app.tupad_people(id) ON DELETE RESTRICT,
 batch_id uuid NOT NULL, year integer NOT NULL, category text NOT NULL CHECK(category IN ('Beneficiaries','Applicants')),
 participation_kind text NOT NULL CHECK(participation_kind IN ('MANUAL_ENTRY','PAYROLL_WORKSHEET','DIDNT_WORK','HISTORICAL_REGISTRY')),
 registration_state text CHECK(registration_state IS NULL), workflow_status app.tupad_status, payment_status text CHECK(payment_status IS NULL),
 tupad_id varchar(120), days_worked integer CHECK(days_worked BETWEEN 0 AND 999999),
 daily_wage numeric CHECK(daily_wage>=0 AND daily_wage<=999999999999.99 AND scale(daily_wage)<=2),
 total_amount numeric CHECK(total_amount>=0 AND total_amount<=999999999999.99 AND scale(total_amount)<=2),
 submission_id uuid UNIQUE, source_file varchar(240), source_sheet varchar(240), source_row integer,
 source_artifact_sha256 varchar(64), import_run_id uuid REFERENCES app.tupad_import_runs(id) ON DELETE RESTRICT,
 validation_disposition text NOT NULL CHECK(validation_disposition IN ('valid','warning')),
 validation_issues jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(validation_issues)='array'),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 created_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT, updated_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(batch_id,year) REFERENCES app.tupad_batches(id,year),
 CONSTRAINT tupad_managed_source_row_unique UNIQUE(source_file,source_artifact_sha256,source_sheet,source_row),
 CONSTRAINT tupad_managed_origin_check CHECK (
   (participation_kind='MANUAL_ENTRY' AND submission_id IS NOT NULL AND num_nonnulls(source_file,source_sheet,source_row,source_artifact_sha256,import_run_id)=0)
   OR (participation_kind<>'MANUAL_ENTRY' AND submission_id IS NULL AND source_file IS NOT NULL AND btrim(source_file)<>''
       AND source_sheet IS NOT NULL AND btrim(source_sheet)<>'' AND source_row IS NOT NULL AND source_row>0
       AND source_artifact_sha256 IS NOT NULL AND source_artifact_sha256 ~ '^[a-f0-9]{64}$' AND import_run_id IS NOT NULL AND workflow_status IS NULL)
 ),
 CONSTRAINT tupad_managed_classification_check CHECK (
  (participation_kind='DIDNT_WORK' AND category='Applicants') OR (participation_kind IN ('PAYROLL_WORKSHEET','HISTORICAL_REGISTRY') AND category='Beneficiaries') OR participation_kind='MANUAL_ENTRY'
 ),
 CONSTRAINT tupad_managed_registry_check CHECK(participation_kind<>'HISTORICAL_REGISTRY' OR (days_worked IS NULL AND daily_wage IS NULL AND total_amount IS NULL))
);
CREATE INDEX tupad_managed_category_batch_idx ON app.tupad_records(category,year,batch_id,created_at,id);
CREATE INDEX tupad_managed_person_idx ON app.tupad_records(person_id);
CREATE INDEX tupad_managed_identifier_idx ON app.tupad_records(tupad_id);
CREATE FUNCTION app.tupad_managed_version() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.person_id IS DISTINCT FROM OLD.person_id OR NEW.created_by IS DISTINCT FROM OLD.created_by
 OR NEW.source_file IS DISTINCT FROM OLD.source_file OR NEW.source_sheet IS DISTINCT FROM OLD.source_sheet OR NEW.source_row IS DISTINCT FROM OLD.source_row
 OR NEW.source_artifact_sha256 IS DISTINCT FROM OLD.source_artifact_sha256 OR NEW.import_run_id IS DISTINCT FROM OLD.import_run_id
 OR NEW.submission_id IS DISTINCT FROM OLD.submission_id OR NEW.participation_kind IS DISTINCT FROM OLD.participation_kind
 THEN RAISE EXCEPTION 'Immutable TUPAD identity or source' USING ERRCODE='42501'; END IF;
 NEW.version:=OLD.version+1; NEW.updated_at:=clock_timestamp(); RETURN NEW;
END; $$;
CREATE TRIGGER tupad_managed_version BEFORE UPDATE ON app.tupad_records FOR EACH ROW EXECUTE FUNCTION app.tupad_managed_version();
-- Fixed non-personal administrative metadata only. No original records.
INSERT INTO app.tupad_batches(id,year,label,source_file) VALUES
 ('a3000000-0000-4000-8000-000000000001',2026,'2026 Batch 300–292','2026Record300_292.xlsx'),
 ('a9880000-0000-4000-8000-000000000001',2026,'2026 Batch 988–952','2026Record988_952.xlsx'),
 ('a0240000-0000-4000-8000-000000000001',2024,'2024 — DOLE Historical Records','2024and2025_fromDOLE.xlsx'),
 ('a0250000-0000-4000-8000-000000000001',2025,'2025 — DOLE Historical Records','2024and2025_fromDOLE.xlsx');
REVOKE ALL ON app.tupad_people,app.tupad_batches,app.tupad_creator_authorizations,app.tupad_import_runs,app.tupad_records FROM PUBLIC;
REVOKE ALL ON FUNCTION app.tupad_managed_version() FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
  EXECUTE format('REVOKE ALL ON app.tupad_people,app.tupad_batches,app.tupad_creator_authorizations,app.tupad_import_runs,app.tupad_records FROM %I',r);
  EXECUTE format('REVOKE ALL ON FUNCTION app.tupad_managed_version() FROM %I',r);
 END LOOP;
END; $$;

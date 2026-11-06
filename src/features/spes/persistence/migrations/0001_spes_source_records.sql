-- DEVELOPMENT ONLY. Existing isolated namespace; no Production DDL or data writes.
BEGIN;
ALTER TABLE app_staging.spes_applications
 ALTER COLUMN application_status DROP NOT NULL,
 ADD COLUMN directory text NOT NULL DEFAULT 'Applicants' CHECK(directory IN ('Applicants','Beneficiaries')),
 ADD COLUMN program_year integer CHECK(program_year BETWEEN 1900 AND 9999),
 ADD COLUMN course text, ADD COLUMN year_level text, ADD COLUMN contact text,
 ADD COLUMN gender text, ADD COLUMN age text, ADD COLUMN address text, ADD COLUMN barangay text,
 ADD COLUMN parents_occupation text, ADD COLUMN parents_income text, ADD COLUMN family_abroad text,
 ADD COLUMN source_file text, ADD COLUMN source_sha256 varchar(64), ADD COLUMN source_sheet text,
 ADD COLUMN source_row integer, ADD COLUMN source_number text, ADD COLUMN source_data jsonb,
 ADD COLUMN needs_review boolean NOT NULL DEFAULT false,
 ADD COLUMN is_test boolean NOT NULL DEFAULT false;
UPDATE app_staging.spes_applications SET directory='Beneficiaries' WHERE application_status IN ('Deployed','Completed');
-- Reviewed developer-owned fixture: hide it, preserving the record and its audit history.
UPDATE app_staging.spes_applications SET is_test=true
 WHERE school='STAGE-SPES-20261106' AND student_name='Synthetic SPES verification 2026-11-06'
 AND source_sha256 IS NULL AND created_by IN(SELECT id FROM app_staging.profiles WHERE username='staging_qa_admin' AND full_name='Synthetic staging admin');
CREATE UNIQUE INDEX spes_source_row_unique ON app_staging.spes_applications(source_sha256,source_sheet,source_row);
CREATE INDEX spes_directory_year_idx ON app_staging.spes_applications(directory,program_year,id) WHERE NOT is_test;
CREATE OR REPLACE FUNCTION app_staging.guard_spes_update() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN
 IF ROW(NEW.id,NEW.submission_id,NEW.created_by,NEW.created_at,NEW.source_file,NEW.source_sha256,NEW.source_sheet,NEW.source_row,NEW.source_number,NEW.source_data,NEW.needs_review,NEW.is_test)
 IS DISTINCT FROM ROW(OLD.id,OLD.submission_id,OLD.created_by,OLD.created_at,OLD.source_file,OLD.source_sha256,OLD.source_sheet,OLD.source_row,OLD.source_number,OLD.source_data,OLD.needs_review,OLD.is_test)
 OR (OLD.source_sha256 IS NOT NULL AND ROW(NEW.directory,NEW.program_year) IS DISTINCT FROM ROW(OLD.directory,OLD.program_year)) THEN
  RAISE EXCEPTION 'Immutable SPES source identity' USING ERRCODE='42501';
 END IF;
 NEW.version:=OLD.version+1;NEW.updated_at:=clock_timestamp();RETURN NEW;
END $$;
CREATE TABLE app_staging.spes_activity_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),record_id uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES app_staging.profiles(id) ON DELETE RESTRICT,
 action text NOT NULL CHECK(action IN ('added','updated','status_changed')),
 record_version integer NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(record_id,record_version)
);
CREATE TABLE app_staging.spes_notification_reads(
 user_id uuid NOT NULL REFERENCES app_staging.profiles(id) ON DELETE CASCADE,
 event_id uuid NOT NULL REFERENCES app_staging.spes_activity_events(id) ON DELETE RESTRICT,
 PRIMARY KEY(user_id,event_id)
);
CREATE FUNCTION app_staging.spes_activity_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION 'Immutable SPES activity' USING ERRCODE='42501'; END $$;
CREATE TRIGGER spes_activity_no_changes BEFORE UPDATE OR DELETE ON app_staging.spes_activity_events FOR EACH ROW EXECUTE FUNCTION app_staging.spes_activity_immutable();
CREATE TRIGGER spes_activity_no_truncate BEFORE TRUNCATE ON app_staging.spes_activity_events FOR EACH STATEMENT EXECUTE FUNCTION app_staging.spes_activity_immutable();
CREATE FUNCTION app_staging.spes_record_activity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE event_action text;
BEGIN
 IF NEW.is_test OR (TG_OP='INSERT' AND NEW.source_sha256 IS NOT NULL) THEN RETURN NEW;END IF;
 event_action:=CASE WHEN TG_OP='INSERT' THEN 'added' WHEN NEW.application_status IS DISTINCT FROM OLD.application_status THEN 'status_changed' ELSE 'updated' END;
 INSERT INTO app_staging.spes_activity_events(record_id,actor_id,action,record_version) VALUES(NEW.id,NEW.updated_by,event_action,NEW.version);
 RETURN NEW;
END $$;
CREATE TRIGGER spes_record_activity AFTER INSERT OR UPDATE ON app_staging.spes_applications FOR EACH ROW EXECUTE FUNCTION app_staging.spes_record_activity();
REVOKE ALL ON app_staging.spes_activity_events,app_staging.spes_notification_reads FROM PUBLIC;
REVOKE ALL ON FUNCTION app_staging.spes_activity_immutable(),app_staging.spes_record_activity() FROM PUBLIC;
GRANT SELECT(directory,program_year,course,year_level,contact,gender,age,address,barangay,parents_occupation,parents_income,family_abroad,source_file,source_sheet,source_row,source_number,source_sha256,needs_review,is_test) ON app_staging.spes_applications TO epeso_tupad_staging_runtime;
GRANT INSERT(directory,program_year,course,year_level,contact,gender,age,address,barangay,parents_occupation,parents_income,family_abroad) ON app_staging.spes_applications TO epeso_tupad_staging_runtime;
GRANT UPDATE(directory,program_year,course,year_level,contact,gender,age,address,barangay,parents_occupation,parents_income,family_abroad) ON app_staging.spes_applications TO epeso_tupad_staging_runtime;
GRANT SELECT(id,record_id,actor_id,action,record_version,created_at) ON app_staging.spes_activity_events TO epeso_tupad_staging_runtime;
GRANT SELECT(user_id,event_id),INSERT(user_id,event_id) ON app_staging.spes_notification_reads TO epeso_tupad_staging_runtime;
DO $$ DECLARE api_role text;BEGIN
 FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN('anon','authenticated','service_role','authenticator') LOOP
  EXECUTE format('REVOKE ALL ON app_staging.spes_activity_events,app_staging.spes_notification_reads FROM %I',api_role);
  EXECUTE format('REVOKE ALL ON FUNCTION app_staging.spes_activity_immutable(),app_staging.spes_record_activity() FROM %I',api_role);
 END LOOP;
END $$;
COMMIT;

-- ADDITIVE LOCAL CANDIDATE ONLY, after normalized 0001. Not journaled/hosted.
-- No backfill: historical and pre-existing classifications keep NULL decisions.
ALTER TABLE app.tupad_records ADD COLUMN application_decision text;
ALTER TABLE app.tupad_records ADD CONSTRAINT tupad_application_decision_check CHECK (
 application_decision IS NULL OR (participation_kind='MANUAL_ENTRY' AND category='Applicants'
 AND application_decision IN ('Pending Review','Approved','Not Approved'))
);
CREATE INDEX tupad_application_directory_idx ON app.tupad_records(application_decision,year,batch_id,id);
CREATE TABLE app.tupad_reviewer_authorizations (
 user_id uuid NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
 program_key text NOT NULL DEFAULT 'TUPAD' CHECK(program_key='TUPAD'),
 capability text NOT NULL CHECK(capability IN ('decide','reopen')),
 granted_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,capability),
 FOREIGN KEY(user_id,program_key) REFERENCES app.user_program_assignments(user_id,program_key) ON DELETE CASCADE
);
CREATE TABLE app.tupad_application_decisions (
 request_id uuid PRIMARY KEY, record_id uuid NOT NULL REFERENCES app.tupad_records(id) ON DELETE RESTRICT,
 from_decision text NOT NULL, to_decision text NOT NULL,
 reason varchar(1000) NOT NULL,
 actor_id uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
 record_version integer NOT NULL CONSTRAINT tupad_decision_version_check CHECK(record_version>1), created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT tupad_decision_record_version UNIQUE(record_id,record_version),
 CONSTRAINT tupad_decision_transition_check CHECK((from_decision='Pending Review' AND to_decision IN ('Approved','Not Approved'))
 OR (from_decision IN ('Approved','Not Approved') AND to_decision='Pending Review')),
 CONSTRAINT tupad_decision_reason_check CHECK(to_decision='Approved' OR length(btrim(reason))>=3)
);
CREATE INDEX tupad_decision_history_idx ON app.tupad_application_decisions(record_id,created_at);
CREATE FUNCTION app.tupad_decisions_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'Application decision history is append only' USING ERRCODE='42501'; END; $$;
CREATE TRIGGER tupad_decisions_no_changes BEFORE UPDATE OR DELETE ON app.tupad_application_decisions FOR EACH ROW EXECUTE FUNCTION app.tupad_decisions_append_only();
CREATE TRIGGER tupad_decisions_no_truncate BEFORE TRUNCATE ON app.tupad_application_decisions FOR EACH STATEMENT EXECUTE FUNCTION app.tupad_decisions_append_only();
REVOKE ALL ON app.tupad_application_decisions,app.tupad_reviewer_authorizations FROM PUBLIC;
REVOKE ALL ON FUNCTION app.tupad_decisions_append_only() FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
  EXECUTE format('REVOKE ALL ON app.tupad_application_decisions,app.tupad_reviewer_authorizations FROM %I',r);
  EXECUTE format('REVOKE ALL ON FUNCTION app.tupad_decisions_append_only() FROM %I',r);
 END LOOP;
END; $$;

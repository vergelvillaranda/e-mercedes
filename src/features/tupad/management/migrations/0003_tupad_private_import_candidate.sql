-- T5 PRIVATE OPERATOR CANDIDATE ONLY. After normalized 0001 and decisions 0002.
-- No active journal enrollment or hosted execution. No personal source values.
CREATE TABLE app.tupad_private_migration_ledger (
 ordinal integer PRIMARY KEY CHECK(ordinal BETWEEN 1 AND 4), file text NOT NULL UNIQUE,
 sha256 varchar(64) NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$')
);
CREATE TABLE app.tupad_import_review_events (
 request_id uuid PRIMARY KEY,
 manifest_digest varchar(64) NOT NULL CHECK(manifest_digest ~ '^[a-f0-9]{64}$'),
 source_file varchar(240) NOT NULL CHECK(source_file IN ('2026Record300_292.xlsx','2026Record988_952.xlsx','2024and2025_fromDOLE.xlsx')),
 source_artifact_sha256 varchar(64) NOT NULL CHECK(source_artifact_sha256 ~ '^[a-f0-9]{64}$'),
 source_sheet varchar(240) NOT NULL CHECK(length(source_sheet)>0), source_row integer NOT NULL CHECK(source_row>0),
 issue_digest varchar(64) NOT NULL CHECK(issue_digest ~ '^[a-f0-9]{64}$'),
 revision integer NOT NULL CHECK(revision>0), disposition text NOT NULL CHECK(disposition IN ('approve','defer')),
 reviewer_id uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
 reason varchar(1000) NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(manifest_digest,source_file,source_sheet,source_row,revision)
);
CREATE TABLE app.tupad_private_import_executions (
 manifest_digest varchar(64) PRIMARY KEY CHECK(manifest_digest ~ '^[a-f0-9]{64}$'),
 run_id uuid NOT NULL UNIQUE REFERENCES app.tupad_import_runs(id) ON DELETE RESTRICT,
 request_id uuid NOT NULL UNIQUE, selection_digest varchar(64) NOT NULL CHECK(selection_digest ~ '^[a-f0-9]{64}$'),
 source_records integer NOT NULL CHECK(source_records>0), imported integer NOT NULL CHECK(imported>=0), deferred integer NOT NULL CHECK(deferred>=0),
 actor_id uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(imported+deferred=source_records)
);
CREATE TABLE app.tupad_private_import_rows (
 manifest_digest varchar(64) NOT NULL REFERENCES app.tupad_private_import_executions(manifest_digest) ON DELETE RESTRICT,
 source_file varchar(240) NOT NULL, source_artifact_sha256 varchar(64) NOT NULL CHECK(source_artifact_sha256 ~ '^[a-f0-9]{64}$'),
 source_sheet varchar(240) NOT NULL, source_row integer NOT NULL CHECK(source_row>0),
 disposition text NOT NULL CHECK(disposition IN ('imported','deferred')),
 review_request_id uuid REFERENCES app.tupad_import_review_events(request_id) ON DELETE RESTRICT,
 record_id uuid UNIQUE REFERENCES app.tupad_records(id) ON DELETE RESTRICT,
 PRIMARY KEY(manifest_digest,source_file,source_sheet,source_row),
 CHECK((disposition='imported' AND record_id IS NOT NULL) OR (disposition='deferred' AND record_id IS NULL AND review_request_id IS NOT NULL))
);
CREATE FUNCTION app.tupad_private_import_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'Private import ledger is append only' USING ERRCODE='42501'; END; $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['tupad_private_migration_ledger','tupad_import_review_events','tupad_private_import_executions','tupad_private_import_rows'] LOOP
  EXECUTE format('CREATE TRIGGER tupad_private_no_changes BEFORE UPDATE OR DELETE ON app.%I FOR EACH ROW EXECUTE FUNCTION app.tupad_private_import_append_only()',t);
  EXECUTE format('CREATE TRIGGER tupad_private_no_truncate BEFORE TRUNCATE ON app.%I FOR EACH STATEMENT EXECUTE FUNCTION app.tupad_private_import_append_only()',t);
  EXECUTE format('REVOKE ALL ON app.%I FROM PUBLIC',t);
 END LOOP;
END; $$;
REVOKE ALL ON FUNCTION app.tupad_private_import_append_only() FROM PUBLIC;
DO $$ DECLARE r text; t text; BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
  FOREACH t IN ARRAY ARRAY['tupad_private_migration_ledger','tupad_import_review_events','tupad_private_import_executions','tupad_private_import_rows'] LOOP
   EXECUTE format('REVOKE ALL ON app.%I FROM %I',t,r);
  END LOOP;
  EXECUTE format('REVOKE ALL ON FUNCTION app.tupad_private_import_append_only() FROM %I',r);
 END LOOP;
END; $$;

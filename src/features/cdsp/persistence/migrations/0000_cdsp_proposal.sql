-- CANDIDATE ONLY; outside the active Drizzle journal. Apply only through the
-- reviewed candidate migration process after the foundation and CDSP role exist.
CREATE TABLE app.cdsp_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  record_number integer NOT NULL,
  activity_date date NOT NULL,
  school varchar(240) NOT NULL,
  participants varchar(120),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES app.profiles(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES app.profiles(id) ON DELETE RESTRICT,
  deleted_at timestamptz,
  deleted_by uuid REFERENCES app.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cdsp_submission_unique UNIQUE (submission_id),
  CONSTRAINT cdsp_record_number_unique UNIQUE (record_number),
  CONSTRAINT cdsp_school_nonempty CHECK (btrim(school) <> ''),
  CONSTRAINT cdsp_record_number_check CHECK (record_number > 0),
  CONSTRAINT cdsp_activity_date_check CHECK (activity_date >= DATE '0001-01-01' AND activity_date <= DATE '9999-12-31'),
  CONSTRAINT cdsp_version_check CHECK (version > 0),
  CONSTRAINT cdsp_deleted_actor_check CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);
CREATE INDEX cdsp_active_date_idx ON app.cdsp_activities(activity_date,record_number) WHERE deleted_at IS NULL;
CREATE INDEX cdsp_deleted_date_idx ON app.cdsp_activities(deleted_at,record_number) WHERE deleted_at IS NOT NULL;
CREATE FUNCTION app.guard_cdsp_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id,NEW.submission_id,NEW.record_number,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.submission_id,OLD.record_number,OLD.created_by,OLD.created_at) THEN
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
REVOKE ALL ON FUNCTION app.guard_cdsp_update() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon','authenticated','service_role','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.cdsp_activities FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_cdsp_update() FROM %I',api_role);
  END LOOP;
END;
$$;

INSERT INTO app.permissions (key,description) VALUES
  ('cdsp.restore','Allows restoring an archived CDSP schedule record after program-scope checks.'),
  ('cdsp.export','Allows exporting authorized CDSP schedule records after program-scope checks.')
ON CONFLICT (key) DO NOTHING;
INSERT INTO app.role_permissions (role_id,permission_id)
SELECT r.id,p.id FROM app.roles r
JOIN app.permissions p ON (p.key='cdsp.restore' OR (r.key IN ('SUPER_ADMIN','ADMIN') AND p.key='cdsp.export'))
WHERE r.key IN ('SUPER_ADMIN','ADMIN','STAFF')
ON CONFLICT DO NOTHING;

GRANT USAGE ON SCHEMA app TO epeso_cdsp_runtime;
GRANT SELECT (id,full_name,username,position_id,role_id,account_status,last_login_at,created_at,updated_at) ON app.profiles TO epeso_cdsp_runtime;
GRANT UPDATE (last_login_at) ON app.profiles TO epeso_cdsp_runtime;
GRANT SELECT (id,key,name,description,is_system,created_at,updated_at) ON app.roles TO epeso_cdsp_runtime;
GRANT SELECT (id,key) ON app.permissions TO epeso_cdsp_runtime;
GRANT SELECT (role_id,permission_id) ON app.role_permissions TO epeso_cdsp_runtime;
GRANT SELECT (user_id,program_key) ON app.user_program_assignments TO epeso_cdsp_runtime;
GRANT INSERT (id,actor_kind,actor_user_id,action,entity_type,entity_id,old_values,new_values,metadata,ip_address,user_agent,created_at) ON app.audit_logs TO epeso_cdsp_runtime;
REVOKE ALL ON TABLE app.cdsp_activities FROM epeso_cdsp_runtime;
GRANT SELECT (id,record_number,activity_date,school,participants,version,deleted_at) ON app.cdsp_activities TO epeso_cdsp_runtime;
GRANT INSERT (submission_id,record_number,activity_date,school,participants,created_by,updated_by) ON app.cdsp_activities TO epeso_cdsp_runtime;
GRANT UPDATE (activity_date,school,participants,updated_by,deleted_at,deleted_by) ON app.cdsp_activities TO epeso_cdsp_runtime;

WITH inserted AS (
  INSERT INTO app.cdsp_activities
    (submission_id,record_number,activity_date,school,participants)
  VALUES
    ('20260211-0000-4000-8000-000000000001',1,'2026-02-11','San Roque National High School','Grade 10'),
    ('20260223-0000-4000-8000-000000000002',2,'2026-02-23','Pablo S. Villafuerte High School','Grade 10'),
    ('20260303-0000-4000-8000-000000000003',3,'2026-03-03','Colasi Integrated School',NULL),
    ('20260303-0000-4000-8000-000000000004',4,'2026-03-03','Pambuhan National High School',NULL),
    ('20260814-0000-4000-8000-000000000005',5,'2026-08-14','Hamoraon Integrated School',NULL),
    ('20260819-0000-4000-8000-000000000006',6,'2026-08-19','Colasi Integrated School',NULL),
    ('20260820-0000-4000-8000-000000000007',7,'2026-08-20','Pablo S. Villafuerte High School','Grades 10 and 12'),
    ('20260929-0000-4000-8000-000000000008',8,'2026-09-29','Lalawigan National High School','Grades 10 and 12'),
    ('20261008-0000-4000-8000-000000000009',9,'2026-10-08','Manguisoc National High School',NULL),
    ('20261126-0000-4000-8000-000000000010',10,'2026-11-26','Mercedes High School',NULL)
  ON CONFLICT (submission_id) DO NOTHING
  RETURNING id,record_number
)
INSERT INTO app.audit_logs (actor_kind,actor_user_id,action,entity_type,entity_id,metadata)
SELECT 'SYSTEM',NULL,'IMPORT','cdsp_activities',id::text,
  jsonb_build_object('source','cdsp_pdf_2026','recordNumber',record_number)
FROM inserted;

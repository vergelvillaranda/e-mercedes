-- LOCAL PROTOTYPE ONLY; outside all migration plans and journals.
-- Not approved hosted SQL. Deliberately refuses every non-fixture database.
DO $$ BEGIN
  IF current_setting('cluster_name') <> 'epeso_t3_disposable'
    OR current_database() !~ '^t3_fixture_[a-f0-9]{10}$'
    OR inet_server_addr() IS NOT NULL OR current_setting('listen_addresses') <> ''
    OR current_setting('server_version_num')::integer / 10000 <> 17
    OR session_user <> 'postgres' THEN RAISE EXCEPTION 'Local prototype target refused'; END IF;
END $$;

-- These synthetic roles must already exist with independently tested flags.
CREATE SCHEMA epeso_tupad_api_fixture;
REVOKE ALL ON SCHEMA epeso_tupad_api_fixture FROM PUBLIC;
GRANT USAGE ON SCHEMA epeso_tupad_api_fixture TO authenticated,epeso_jwt_reader_fixture;
CREATE SCHEMA epeso_tupad_rpc_private_fixture;
REVOKE ALL ON SCHEMA epeso_tupad_rpc_private_fixture FROM PUBLIC;
GRANT USAGE ON SCHEMA epeso_tupad_rpc_private_fixture TO authenticated,epeso_jwt_reader_fixture;
GRANT USAGE ON SCHEMA app TO epeso_jwt_reader_fixture;
GRANT SELECT(id,role_id,account_status) ON app.profiles TO epeso_jwt_reader_fixture;
GRANT SELECT(id,key,is_system) ON app.roles TO epeso_jwt_reader_fixture;
GRANT SELECT(id,key) ON app.permissions TO epeso_jwt_reader_fixture;
GRANT SELECT(role_id,permission_id) ON app.role_permissions TO epeso_jwt_reader_fixture;
GRANT SELECT(user_id,program_key) ON app.user_program_assignments TO epeso_jwt_reader_fixture;
GRANT SELECT(id,first_name,middle_name,last_name,extension_name,barangay,municipality) ON app.tupad_people TO epeso_jwt_reader_fixture;
GRANT SELECT(id,person_id,batch_id,year,category,application_decision,workflow_status,participation_kind,version,tupad_id) ON app.tupad_records TO epeso_jwt_reader_fixture;
GRANT SELECT(id,year,label) ON app.tupad_batches TO epeso_jwt_reader_fixture;

-- GUCs are NOT a verifier. The privileged trust boundary is the crypto-checking
-- gateway, as in PostgREST. Ordinary callers get neither its SQL credential nor
-- SET ROLE rights. Gateway SQL-credential theft can impersonate: residual risk.
CREATE FUNCTION app.tupad_jwt_can_read_fixture() RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE c jsonb; actor uuid;
BEGIN
  IF session_user <> 'epeso_jwt_gateway_fixture' OR current_setting('role') <> 'authenticated' THEN RETURN false; END IF;
  c := nullif(current_setting('request.jwt.claims',true),'')::jsonb;
  IF c IS NULL OR jsonb_typeof(c) IS DISTINCT FROM 'object'
    OR c->>'iss' IS DISTINCT FROM 'https://epeso-jwt-fixture.invalid/auth/v1'
    OR c->>'aud' IS DISTINCT FROM 'authenticated' OR c->>'role' IS DISTINCT FROM 'authenticated'
    OR jsonb_typeof(c->'exp') IS DISTINCT FROM 'number' OR jsonb_typeof(c->'sub') IS DISTINCT FROM 'string'
    OR (c->>'exp')::numeric <= extract(epoch FROM statement_timestamp()) THEN RETURN false; END IF;
  actor := (c->>'sub')::uuid;
  RETURN EXISTS(SELECT 1 FROM app.profiles p JOIN app.roles r ON r.id=p.role_id
    WHERE p.id=actor AND p.account_status='ACTIVE' AND r.is_system
      AND r.key IN('SUPER_ADMIN','ADMIN','STAFF','ENCODER','VIEWER')
      AND EXISTS(SELECT 1 FROM app.role_permissions rp JOIN app.permissions k ON k.id=rp.permission_id WHERE rp.role_id=r.id AND k.key='tupad.view')
      AND (r.key='SUPER_ADMIN' OR EXISTS(SELECT 1 FROM app.user_program_assignments a WHERE a.user_id=p.id AND a.program_key='TUPAD')));
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN false;
END $$;
ALTER FUNCTION app.tupad_jwt_can_read_fixture() OWNER TO epeso_jwt_reader_fixture;
REVOKE ALL ON FUNCTION app.tupad_jwt_can_read_fixture() FROM PUBLIC;

ALTER TABLE app.tupad_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tupad_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tupad_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY tupad_jwt_records_fixture ON app.tupad_records FOR SELECT TO epeso_jwt_reader_fixture USING (app.tupad_jwt_can_read_fixture());
CREATE POLICY tupad_jwt_people_fixture ON app.tupad_people FOR SELECT TO epeso_jwt_reader_fixture
  USING(app.tupad_jwt_can_read_fixture() AND EXISTS(SELECT 1 FROM app.tupad_records r WHERE r.person_id=tupad_people.id));
CREATE POLICY tupad_jwt_batches_fixture ON app.tupad_batches FOR SELECT TO epeso_jwt_reader_fixture
  USING(app.tupad_jwt_can_read_fixture() AND EXISTS(SELECT 1 FROM app.tupad_records r WHERE r.batch_id=tupad_batches.id AND r.year=tupad_batches.year));

-- Private projection. No caller-selected SQL, identity, schema or columns.
-- A NOLOGIN, NOBYPASSRLS, non-table-owner definer: NOT maintenance/service_role.
CREATE FUNCTION epeso_tupad_rpc_private_fixture.read_directory(q jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE directory text; search text; page integer; size integer; requested uuid; result jsonb;
BEGIN
  IF NOT app.tupad_jwt_can_read_fixture() THEN RAISE insufficient_privilege USING MESSAGE='Read denied'; END IF;
  IF jsonb_typeof(q)<>'object' OR (q-ARRAY['directory','search','page','pageSize','id']) <> '{}'::jsonb
    OR jsonb_typeof(q->'directory') IS DISTINCT FROM 'string' OR q->>'directory' NOT IN('Beneficiaries','Applicants')
    OR jsonb_typeof(q->'search') IS DISTINCT FROM 'string' OR length(q->>'search')>120 OR q->>'search' ~ '[[:cntrl:]]'
    OR jsonb_typeof(q->'page') IS DISTINCT FROM 'number' OR q->>'page' !~ '^[0-9]{1,5}$'
    OR jsonb_typeof(q->'pageSize') IS DISTINCT FROM 'number' OR q->>'pageSize' NOT IN('10','20','50')
    OR (q ? 'id' AND (jsonb_typeof(q->'id') IS DISTINCT FROM 'string' OR q->>'id' !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'))
    THEN RAISE invalid_parameter_value USING MESSAGE='Invalid read query'; END IF;
  directory:=q->>'directory'; search:=q->>'search'; page:=(q->>'page')::integer; size:=(q->>'pageSize')::integer; requested:=(q->>'id')::uuid;
  IF page<1 OR page>10000 OR (requested IS NOT NULL AND (page<>1 OR search<>'')) THEN RAISE invalid_parameter_value USING MESSAGE='Invalid read query'; END IF;
  WITH visible AS (
    SELECT r.id,r.tupad_id AS "tupadId",concat_ws(' ',p.first_name,p.middle_name,p.last_name,p.extension_name) AS "fullName",
      r.year,r.batch_id AS "batchId",b.label AS "batchLabel",r.category,r.application_decision AS "applicationDecision",
      r.workflow_status AS "workflowStatus",r.participation_kind AS "participationKind",r.version
    FROM app.tupad_records r JOIN app.tupad_people p ON p.id=r.person_id JOIN app.tupad_batches b ON b.id=r.batch_id AND b.year=r.year
    WHERE ((directory='Beneficiaries' AND (r.category='Beneficiaries' OR r.application_decision='Approved'))
      OR (directory='Applicants' AND r.category='Applicants' AND r.application_decision IS DISTINCT FROM 'Approved'))
      AND (requested IS NULL OR r.id=requested)
      AND (search='' OR position(lower(search) IN lower(concat_ws(' ',p.first_name,p.middle_name,p.last_name,p.extension_name,r.tupad_id,p.barangay,p.municipality,r.year::text)))>0)
  ), limited AS (SELECT * FROM visible ORDER BY "fullName",id LIMIT CASE WHEN requested IS NULL THEN size ELSE 1 END OFFSET (page-1)*size)
  SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(to_jsonb(l) ORDER BY l."fullName",l.id) FROM limited l),'[]'::jsonb),
    'total',(SELECT count(*) FROM visible),'page',page,'pageSize',size) INTO result;
  RETURN result;
END $$;
ALTER FUNCTION epeso_tupad_rpc_private_fixture.read_directory(jsonb) OWNER TO epeso_jwt_reader_fixture;
REVOKE ALL ON FUNCTION epeso_tupad_rpc_private_fixture.read_directory(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION epeso_tupad_rpc_private_fixture.read_directory(jsonb) TO authenticated;

-- ONLY this schema is a proposed exposed API surface; the definer stays out.
-- Its invoker wrapper adds no privileges. app still has no API-role USAGE.
CREATE FUNCTION epeso_tupad_api_fixture.read_directory(q jsonb) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS 'SELECT epeso_tupad_rpc_private_fixture.read_directory(q)';
ALTER FUNCTION epeso_tupad_api_fixture.read_directory(jsonb) OWNER TO epeso_jwt_reader_fixture;
REVOKE ALL ON FUNCTION epeso_tupad_api_fixture.read_directory(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION epeso_tupad_api_fixture.read_directory(jsonb) TO authenticated;
-- app is not exposed; authenticated/anon/service_role retain NO app USAGE.
-- No PUBLIC/TEMP revocations, runtime activation, import or audit changes.

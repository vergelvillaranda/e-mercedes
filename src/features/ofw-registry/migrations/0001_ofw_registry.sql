-- PROPOSAL ONLY. No account approvals or live activation. Atomic migration/import requires separate approval.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE app.ofw_access(user_id uuid PRIMARY KEY REFERENCES app.profiles(id),approved_by uuid NOT NULL REFERENCES app.profiles(id),approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),reference text NOT NULL CHECK(length(btrim(reference)) BETWEEN 8 AND 500),version integer NOT NULL DEFAULT 1 CHECK(version>0),revoked_at timestamptz);
CREATE TABLE app.ofw_import_batches(workbook_sha256 text PRIMARY KEY CHECK(workbook_sha256~'^[a-f0-9]{64}$'),payload_sha256 text NOT NULL CHECK(payload_sha256~'^[a-f0-9]{64}$'),filename text NOT NULL,sheet text NOT NULL CHECK(sheet='Clean List'),person_count integer NOT NULL CHECK(person_count=1315),household_count integer NOT NULL CHECK(household_count=4280),created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE app.ofw_applicants(id uuid PRIMARY KEY,origin text NOT NULL CHECK(origin IN('HISTORICAL','MANUAL')),profile jsonb NOT NULL CHECK(jsonb_typeof(profile)='object'),raw_cells jsonb NOT NULL CHECK(jsonb_typeof(raw_cells)='object'),workbook_sha256 text REFERENCES app.ofw_import_batches(workbook_sha256),source_row integer CHECK(source_row>=5),source_number text,source_reference text,barangay_number text,row_hash text CHECK(row_hash~'^[a-f0-9]{64}$'),created_by uuid REFERENCES app.profiles(id),created_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(workbook_sha256,source_row),CHECK((origin='HISTORICAL' AND workbook_sha256 IS NOT NULL AND source_row IS NOT NULL AND row_hash IS NOT NULL AND created_by IS NULL) OR(origin='MANUAL' AND created_by IS NOT NULL AND workbook_sha256 IS NULL AND source_row IS NULL AND source_number IS NULL AND source_reference IS NULL AND barangay_number IS NULL AND row_hash IS NULL AND raw_cells='{}')));
CREATE TABLE app.ofw_household_members(id uuid PRIMARY KEY,person_id uuid NOT NULL REFERENCES app.ofw_applicants(id),source_row integer CHECK(source_row>=5),profile jsonb NOT NULL CHECK(jsonb_typeof(profile)='object'),raw_cells jsonb NOT NULL CHECK(jsonb_typeof(raw_cells)='object'),row_hash text NOT NULL CHECK(row_hash~'^[a-f0-9]{64}$'),UNIQUE(person_id,source_row));
CREATE TABLE app.ofw_management(record_id uuid PRIMARY KEY REFERENCES app.ofw_applicants(id),version integer NOT NULL DEFAULT 1 CHECK(version>0),correction jsonb CHECK(jsonb_typeof(correction)='object'),deleted_at timestamptz,deleted_by uuid REFERENCES app.profiles(id),restore_until timestamptz,delete_reason text,CHECK((deleted_at IS NULL AND deleted_by IS NULL AND restore_until IS NULL AND delete_reason IS NULL) OR(deleted_at IS NOT NULL AND deleted_by IS NOT NULL AND restore_until=deleted_at+interval '72 hours' AND restore_until IS NOT NULL AND length(btrim(delete_reason)) BETWEEN 8 AND 500 AND delete_reason IS NOT NULL)));
CREATE TABLE app.ofw_history(request_id uuid PRIMARY KEY,record_id uuid NOT NULL REFERENCES app.ofw_applicants(id),actor_id uuid REFERENCES app.profiles(id),operation text NOT NULL CHECK(operation IN('import','create','edit','archive','restore')),expected_version integer NOT NULL,version integer NOT NULL CHECK(version>0),payload jsonb NOT NULL,reason text NOT NULL,before_state jsonb NOT NULL,after_state jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(record_id,version),CHECK((operation='import')=(actor_id IS NULL)));
CREATE INDEX ofw_name_idx ON app.ofw_applicants(lower(profile->>'fullName'),id);
CREATE INDEX ofw_household_parent_idx ON app.ofw_household_members(person_id,source_row);
CREATE INDEX ofw_archive_idx ON app.ofw_management(deleted_at,record_id) WHERE deleted_at IS NOT NULL;
CREATE FUNCTION app.ofw_actor() RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid;jwt uuid;BEGIN
 BEGIN actor:=nullif(current_setting('app.ofw_actor',true),'')::uuid;jwt:=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;EXCEPTION WHEN invalid_text_representation THEN RETURN NULL;END;
 IF jwt IS NOT NULL AND jwt IS DISTINCT FROM actor THEN RETURN NULL;END IF;
 IF NOT EXISTS(SELECT 1 FROM app.profiles p JOIN app.roles r ON r.id=p.role_id JOIN app.ofw_access a ON a.user_id=p.id WHERE p.id=actor AND p.account_status='ACTIVE' AND r.key='SUPER_ADMIN' AND r.is_system AND a.revoked_at IS NULL AND (SELECT count(DISTINCT pm.key) FROM app.role_permissions rp JOIN app.permissions pm ON pm.id=rp.permission_id WHERE rp.role_id=p.role_id AND pm.key IN('ofw.view','ofw.create','ofw.update','ofw.archive','ofw.restore'))=5) THEN RETURN NULL;END IF;
 RETURN actor;END $$;
CREATE FUNCTION app.ofw_access_scope() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT user_id::text||':'||version::text FROM app.ofw_access WHERE user_id=app.ofw_actor() AND revoked_at IS NULL $$;
CREATE FUNCTION app.ofw_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION 'Immutable registry source/history' USING ERRCODE='42501';END $$;
CREATE FUNCTION app.ofw_access_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$ BEGIN
 IF TG_OP='UPDATE' AND (NEW.user_id<>OLD.user_id OR NEW.version<>OLD.version+1) THEN RAISE EXCEPTION 'Approval revision conflict' USING ERRCODE='40001';END IF;
 INSERT INTO app.audit_logs(actor_kind,actor_user_id,action,entity_type,entity_id,metadata) VALUES('SYSTEM',NULL,CASE WHEN TG_OP='INSERT' THEN 'CREATE' ELSE 'UPDATE' END,'ofw_access',NEW.user_id::text,jsonb_build_object('version',NEW.version,'revoked',NEW.revoked_at IS NOT NULL,'reference',NEW.reference,'approved_by',NEW.approved_by));RETURN NEW;END $$;
CREATE TRIGGER ofw_access_audited AFTER INSERT OR UPDATE ON app.ofw_access FOR EACH ROW EXECUTE FUNCTION app.ofw_access_audit();
CREATE TRIGGER ofw_access_no_delete BEFORE DELETE ON app.ofw_access FOR EACH ROW EXECUTE FUNCTION app.ofw_immutable();
CREATE TRIGGER ofw_access_no_truncate BEFORE TRUNCATE ON app.ofw_access FOR EACH STATEMENT EXECUTE FUNCTION app.ofw_immutable();
CREATE FUNCTION app.ofw_validate(document jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE p jsonb;h jsonb;v jsonb;k text;BEGIN
 IF jsonb_typeof(document) IS DISTINCT FROM 'object' OR document-ARRAY['profile','households']<>'{}' OR NOT(document ?& ARRAY['profile','households']) THEN RETURN false;END IF;
 p:=document->'profile';h:=document->'households';
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR jsonb_typeof(h) IS DISTINCT FROM 'array' OR jsonb_array_length(h)>100 OR length(btrim(p->>'fullName')) NOT BETWEEN 1 AND 500 OR p->>'fullName' IS NULL THEN RETURN false;END IF;
 IF NOT(p ?& ARRAY['fullName','birthDate','recordedAge','gender','barangay','contact','currentOfw','owwa','employmentDuration','employmentCountry','occupationAbroad','civilStatus','fourPs','nextOfKin','kinRelationship','remarks','originalAddress','destinationCountry','recruitmentAgency','processingStatus']) OR p-ARRAY['fullName','birthDate','recordedAge','gender','barangay','contact','currentOfw','owwa','employmentDuration','employmentCountry','occupationAbroad','civilStatus','fourPs','nextOfKin','kinRelationship','remarks','originalAddress','destinationCountry','recruitmentAgency','processingStatus']<>'{}' THEN RETURN false;END IF;
 FOR k,v IN SELECT * FROM jsonb_each(p) LOOP IF jsonb_typeof(v) NOT IN('string','null') OR length(v#>>'{}')>2000 THEN RETURN false;END IF;END LOOP;
 IF p->>'processingStatus' IS NOT NULL AND p->>'processingStatus' NOT IN('Pre-departure','Documentation','Deployed','Returned') THEN RETURN false;END IF;
 IF p->>'birthDate' IS NOT NULL AND ((p->>'birthDate')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR (p->>'birthDate')::date<date '1900-01-01') THEN RETURN false;END IF;
 IF p->>'recordedAge' IS NOT NULL AND (p->>'recordedAge')!~'^[0-9]{1,3}$' THEN RETURN false;END IF;
 IF (SELECT count(DISTINCT value->>'id') FROM jsonb_array_elements(h))<>jsonb_array_length(h) THEN RETURN false;END IF;
 FOR v IN SELECT value FROM jsonb_array_elements(h) LOOP
  IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR NOT(v ?& ARRAY['id','name','relationship','recordedAge','occupationStatus']) OR v-ARRAY['id','name','relationship','recordedAge','occupationStatus']<>'{}' OR v->>'id' IS NULL OR (v->>'id')!~'^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' OR length(btrim(v->>'name')) NOT BETWEEN 1 AND 500 OR v->>'name' IS NULL THEN RETURN false;END IF;
  FOR k,p IN SELECT * FROM jsonb_each(v) LOOP IF jsonb_typeof(p) NOT IN('string','null') OR length(p#>>'{}')>2000 THEN RETURN false;END IF;END LOOP;
 END LOOP;
 RETURN true;EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN false;END $$;
CREATE FUNCTION app.ofw_document(target uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(m.correction,jsonb_build_object('profile',r.profile,'households',coalesce((SELECT jsonb_agg(h.profile||jsonb_build_object('id',h.id) ORDER BY h.source_row) FROM app.ofw_household_members h WHERE h.person_id=r.id),'[]'::jsonb))) FROM app.ofw_applicants r JOIN app.ofw_management m ON m.record_id=r.id WHERE r.id=target AND app.ofw_actor() IS NOT NULL
$$;
CREATE FUNCTION app.ofw_write(operation text,target uuid,expected integer,request uuid,body jsonb) RETURNS TABLE(id uuid,version integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid;prior app.ofw_history%ROWTYPE;s app.ofw_management%ROWTYPE;before_value jsonb;after_value jsonb;reason_text text;moment timestamptz;member_value jsonb;BEGIN
 actor:=app.ofw_actor();IF actor IS NULL THEN RAISE EXCEPTION 'OFW access denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM app.profiles WHERE profiles.id=actor FOR SHARE;PERFORM 1 FROM app.ofw_access WHERE user_id=actor FOR SHARE;
 IF app.ofw_actor() IS NULL THEN RAISE EXCEPTION 'OFW access denied' USING ERRCODE='42501';END IF;
 IF operation IS NULL OR operation NOT IN('create','edit','archive','restore') OR target IS NULL OR request IS NULL OR expected IS NULL OR body IS NULL OR jsonb_typeof(body)<>'object' OR (operation='create' AND expected<>0) OR (operation<>'create' AND expected<1) THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(request::text,1315));SELECT * INTO prior FROM app.ofw_history WHERE request_id=request;
 IF FOUND THEN IF prior.actor_id IS DISTINCT FROM actor OR prior.record_id<>target OR prior.operation<>operation OR prior.expected_version<>expected OR prior.payload<>body THEN RAISE EXCEPTION 'Submission conflict' USING ERRCODE='40001';END IF;RETURN QUERY SELECT target,prior.version;RETURN;END IF;
 IF (operation='create' AND body-ARRAY['document']<>'{}') OR(operation='edit' AND body-ARRAY['document','reason']<>'{}') OR(operation='archive' AND body-ARRAY['reason','confirmed']<>'{}') OR(operation='restore' AND body<>'{}') THEN RAISE EXCEPTION 'Unknown action field' USING ERRCODE='22023';END IF;
 IF operation IN('create','edit') AND NOT app.ofw_validate(body->'document') THEN RAISE EXCEPTION 'Invalid OFW information' USING ERRCODE='22023';END IF;
 IF operation='create' THEN
  INSERT INTO app.ofw_applicants(id,origin,profile,raw_cells,created_by) VALUES(target,'MANUAL',body->'document'->'profile','{}',actor);
  FOR member_value IN SELECT value FROM jsonb_array_elements(body->'document'->'households') LOOP
   INSERT INTO app.ofw_household_members(id,person_id,profile,raw_cells,row_hash) VALUES((member_value->>'id')::uuid,target,member_value-'id','{}',encode(sha256(convert_to(member_value::text,'UTF8')),'hex'));
  END LOOP;
  INSERT INTO app.ofw_management(record_id,correction) VALUES(target,body->'document');before_value:='{}';reason_text:='Manual registry record created.';
 ELSE
  SELECT * INTO s FROM app.ofw_management WHERE record_id=target FOR UPDATE;
  IF NOT FOUND OR s.version<>expected THEN RAISE EXCEPTION 'Record version conflict' USING ERRCODE='40001';END IF;
  before_value:=jsonb_build_object('document',app.ofw_document(target),'management',to_jsonb(s));
  IF operation='edit' THEN reason_text:=btrim(body->>'reason');IF s.deleted_at IS NOT NULL OR reason_text IS NULL OR length(reason_text) NOT BETWEEN 8 AND 500 THEN RAISE EXCEPTION 'Correction reason required' USING ERRCODE='22023';END IF;UPDATE app.ofw_management m SET correction=body->'document',version=m.version+1 WHERE record_id=target;
  ELSIF operation='archive' THEN reason_text:=btrim(body->>'reason');IF s.deleted_at IS NOT NULL OR body->'confirmed' IS DISTINCT FROM 'true'::jsonb OR reason_text IS NULL OR length(reason_text) NOT BETWEEN 8 AND 500 THEN RAISE EXCEPTION 'Archive reason and confirmation required' USING ERRCODE='22023';END IF;moment:=clock_timestamp();UPDATE app.ofw_management m SET deleted_at=moment,restore_until=moment+interval '72 hours',deleted_by=actor,delete_reason=reason_text,version=m.version+1 WHERE record_id=target;
  ELSE IF s.deleted_at IS NULL OR clock_timestamp()>=s.restore_until THEN RAISE EXCEPTION 'Recovery window unavailable' USING ERRCODE='42501';END IF;reason_text:='Restored within the approved 72-hour window.';UPDATE app.ofw_management m SET deleted_at=NULL,restore_until=NULL,deleted_by=NULL,delete_reason=NULL,version=m.version+1 WHERE record_id=target;
  END IF;
 END IF;
 SELECT jsonb_build_object('document',app.ofw_document(target),'management',to_jsonb(m)) INTO after_value FROM app.ofw_management m WHERE record_id=target;
 INSERT INTO app.ofw_history(request_id,record_id,actor_id,operation,expected_version,version,payload,reason,before_state,after_state) VALUES(request,target,actor,operation,expected,(after_value->'management'->>'version')::integer,body,reason_text,before_value,after_value);
 INSERT INTO app.audit_logs(actor_kind,actor_user_id,action,entity_type,entity_id,metadata) VALUES('USER',actor,CASE operation WHEN 'create' THEN 'CREATE' WHEN 'edit' THEN 'UPDATE' WHEN 'archive' THEN 'ARCHIVE' ELSE 'RESTORE' END,'ofw_applicants',target::text,jsonb_build_object('request_id',request,'version',after_value->'management'->'version'));
 RETURN QUERY SELECT target,(after_value->'management'->>'version')::integer;END $$;
CREATE FUNCTION app.ofw_import(payload_text text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE payload jsonb;p jsonb;h jsonb;r app.ofw_applicants%ROWTYPE;inserted integer:=0;BEGIN
 IF current_setting('role',true)<>'epeso_ofw_importer' THEN RAISE EXCEPTION 'Dedicated importer required' USING ERRCODE='42501';END IF;
 IF encode(sha256(convert_to(payload_text,'UTF8')),'hex')<>'57eb87ff3d29a826704a4abab1e019736b4efec068bc238fac7f263189f7c691' THEN RAISE EXCEPTION 'Bound import hash mismatch' USING ERRCODE='22023';END IF;
 payload:=payload_text::jsonb;IF payload->>'workbookSha256'<>'2fc94f1ea5ec1e04189c640752bb7ec00e0b4859e808825984aab8efc940e24a' OR payload->>'sheet'<>'Clean List' OR jsonb_array_length(payload->'persons')<>1315 OR (SELECT sum(jsonb_array_length(value->'households')) FROM jsonb_array_elements(payload->'persons'))<>4280 THEN RAISE EXCEPTION 'Source counts mismatch' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(payload->>'workbookSha256',1315));
 INSERT INTO app.ofw_import_batches(workbook_sha256,payload_sha256,filename,sheet,person_count,household_count) VALUES(payload->>'workbookSha256','57eb87ff3d29a826704a4abab1e019736b4efec068bc238fac7f263189f7c691',payload->>'filename','Clean List',1315,4280) ON CONFLICT DO NOTHING;
 FOR p IN SELECT value FROM jsonb_array_elements(payload->'persons') LOOP
  SELECT * INTO r FROM app.ofw_applicants WHERE id=(p->>'id')::uuid;
  IF FOUND THEN IF r.origin<>'HISTORICAL' OR r.profile<>p->'profile' OR r.raw_cells<>p->'raw' OR r.row_hash<>p->>'rowHash' OR r.source_row<>(p->>'sourceRow')::integer OR r.workbook_sha256<>payload->>'workbookSha256' THEN RAISE EXCEPTION 'Existing source mismatch' USING ERRCODE='40001';END IF;
  ELSE
   INSERT INTO app.ofw_applicants(id,origin,profile,raw_cells,workbook_sha256,source_row,source_number,source_reference,barangay_number,row_hash) VALUES((p->>'id')::uuid,'HISTORICAL',p->'profile',p->'raw',payload->>'workbookSha256',(p->>'sourceRow')::integer,p->>'sourceNumber',p->>'sourceReference',p->>'barangayNumber',p->>'rowHash');
   INSERT INTO app.ofw_management(record_id) VALUES((p->>'id')::uuid);
   INSERT INTO app.ofw_history(request_id,record_id,operation,expected_version,version,payload,reason,before_state,after_state) VALUES((p->>'id')::uuid,(p->>'id')::uuid,'import',0,1,jsonb_build_object('source_row',p->'sourceRow','row_hash',p->'rowHash'),'Historical Clean List source retained.','{}',jsonb_build_object('origin','HISTORICAL'));
   INSERT INTO app.audit_logs(actor_kind,actor_user_id,action,entity_type,entity_id,metadata) VALUES('SYSTEM',NULL,'IMPORT','ofw_applicants',p->>'id',jsonb_build_object('source_row',p->'sourceRow','row_hash',p->'rowHash'));inserted:=inserted+1;
  END IF;
  FOR h IN SELECT value FROM jsonb_array_elements(p->'households') LOOP
   IF EXISTS(SELECT 1 FROM app.ofw_household_members WHERE id=(h->>'id')::uuid) THEN
    IF NOT EXISTS(SELECT 1 FROM app.ofw_household_members WHERE id=(h->>'id')::uuid AND person_id=(p->>'id')::uuid AND source_row=(h->>'sourceRow')::integer AND raw_cells=h->'raw' AND row_hash=h->>'rowHash' AND profile=h-ARRAY['id','personId','sourceRow','raw','rowHash']) THEN RAISE EXCEPTION 'Household source mismatch' USING ERRCODE='40001';END IF;
   ELSE INSERT INTO app.ofw_household_members(id,person_id,source_row,profile,raw_cells,row_hash) VALUES((h->>'id')::uuid,(p->>'id')::uuid,(h->>'sourceRow')::integer,h-ARRAY['id','personId','sourceRow','raw','rowHash'],h->'raw',h->>'rowHash');END IF;
  END LOOP;
 END LOOP;RETURN inserted;END $$;
DO $$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['ofw_import_batches','ofw_applicants','ofw_household_members','ofw_history'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON app.%I FOR EACH ROW EXECUTE FUNCTION app.ofw_immutable()',t||'_immutable',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON app.%I FOR EACH STATEMENT EXECUTE FUNCTION app.ofw_immutable()',t||'_no_truncate',t);
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='epeso_ofw_importer') THEN RAISE EXCEPTION 'Importer already installed';END IF;
 CREATE ROLE epeso_ofw_importer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
END $$;
REVOKE ALL ON app.ofw_access,app.ofw_import_batches,app.ofw_applicants,app.ofw_household_members,app.ofw_management,app.ofw_history FROM PUBLIC;
REVOKE ALL ON FUNCTION app.ofw_actor(),app.ofw_access_scope(),app.ofw_immutable(),app.ofw_access_audit(),app.ofw_validate(jsonb),app.ofw_document(uuid),app.ofw_write(text,uuid,integer,uuid,jsonb),app.ofw_import(text) FROM PUBLIC;
DO $$ DECLARE r text;t text;f record;BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN('anon','authenticated','service_role','authenticator','epeso_tupad_runtime','epeso_ofw_importer') LOOP
  FOREACH t IN ARRAY ARRAY['ofw_access','ofw_import_batches','ofw_applicants','ofw_household_members','ofw_management','ofw_history'] LOOP EXECUTE format('REVOKE ALL ON app.%I FROM %I',t,r);END LOOP;
  FOR f IN SELECT oid::regprocedure AS sig FROM pg_proc WHERE pronamespace='app'::regnamespace AND proname LIKE 'ofw_%' LOOP EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I',f.sig,r);END LOOP;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['ofw_access','ofw_import_batches','ofw_applicants','ofw_household_members','ofw_management','ofw_history'] LOOP EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);IF t<>'ofw_access' THEN EXECUTE format('GRANT SELECT ON app.%I TO epeso_tupad_runtime',t);EXECUTE format('CREATE POLICY %I ON app.%I FOR SELECT TO epeso_tupad_runtime USING ((SELECT app.ofw_actor()) IS NOT NULL)',t||'_read',t);END IF;END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION app.ofw_actor(),app.ofw_access_scope(),app.ofw_document(uuid),app.ofw_write(text,uuid,integer,uuid,jsonb) TO epeso_tupad_runtime;
GRANT USAGE ON SCHEMA app TO epeso_ofw_importer;
GRANT EXECUTE ON FUNCTION app.ofw_import(text) TO epeso_ofw_importer;
COMMIT;

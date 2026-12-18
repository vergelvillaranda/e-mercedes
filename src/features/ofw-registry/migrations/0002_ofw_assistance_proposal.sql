-- PROPOSAL ONLY. Keep OFW assistance records disabled until this migration and access are approved.
BEGIN;
SET LOCAL lock_timeout='5s';

CREATE TABLE app.ofw_assistance(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 record_id uuid NOT NULL REFERENCES app.ofw_applicants(id),
 request_id uuid NOT NULL UNIQUE,
 assistance_type text NOT NULL CHECK(length(btrim(assistance_type)) BETWEEN 1 AND 160 AND assistance_type!~'[[:cntrl:]]'),
 provided_on date NOT NULL,
 details text NOT NULL CHECK(length(btrim(details)) BETWEEN 1 AND 2000 AND details!~'[[:cntrl:]]'),
 outcome text CHECK(outcome IS NULL OR(length(btrim(outcome)) BETWEEN 1 AND 1000 AND outcome!~'[[:cntrl:]]')),
 actor_id uuid NOT NULL REFERENCES app.profiles(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ofw_assistance_person_date_idx ON app.ofw_assistance(record_id,provided_on DESC,created_at DESC,id);

CREATE FUNCTION app.ofw_assistance_write(target uuid,request uuid,body jsonb)
RETURNS TABLE(id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid;prior app.ofw_assistance%ROWTYPE;new_id uuid;service_date date;
BEGIN
 actor:=app.ofw_actor();
 IF actor IS NULL THEN RAISE EXCEPTION 'OFW access denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM app.profiles WHERE profiles.id=actor FOR SHARE;
 PERFORM 1 FROM app.ofw_access WHERE user_id=actor FOR SHARE;
 IF app.ofw_actor() IS NULL THEN RAISE EXCEPTION 'OFW access denied' USING ERRCODE='42501';END IF;
 IF target IS NULL OR request IS NULL OR body IS NULL OR jsonb_typeof(body)<>'object'
   OR body-ARRAY['assistanceType','providedOn','details','outcome']<>'{}'
   OR NOT(body ?& ARRAY['assistanceType','providedOn','details','outcome'])
   OR jsonb_typeof(body->'assistanceType') IS DISTINCT FROM 'string'
   OR jsonb_typeof(body->'providedOn') IS DISTINCT FROM 'string'
   OR jsonb_typeof(body->'details') IS DISTINCT FROM 'string'
   OR jsonb_typeof(body->'outcome') NOT IN('string','null')
   OR length(btrim(body->>'assistanceType')) NOT BETWEEN 1 AND 160
   OR length(btrim(body->>'details')) NOT BETWEEN 1 AND 2000
   OR (body->>'outcome' IS NOT NULL AND length(btrim(body->>'outcome')) NOT BETWEEN 1 AND 1000)
   OR coalesce(body->>'assistanceType','')~'[[:cntrl:]]'
   OR coalesce(body->>'details','')~'[[:cntrl:]]'
   OR coalesce(body->>'outcome','')~'[[:cntrl:]]'
   OR body->>'providedOn'!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
   RAISE EXCEPTION 'Invalid assistance information' USING ERRCODE='22023';
 END IF;
 BEGIN service_date:=(body->>'providedOn')::date;
 EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RAISE EXCEPTION 'Invalid assistance date' USING ERRCODE='22023';END;
 PERFORM pg_advisory_xact_lock(hashtextextended(request::text,1316));
 SELECT * INTO prior FROM app.ofw_assistance WHERE request_id=request;
 IF FOUND THEN
  IF prior.record_id<>target OR prior.actor_id<>actor OR prior.assistance_type<>body->>'assistanceType'
    OR prior.provided_on<>service_date OR prior.details<>body->>'details'
    OR prior.outcome IS DISTINCT FROM body->>'outcome' THEN
    RAISE EXCEPTION 'Assistance submission conflict' USING ERRCODE='40001';
  END IF;
  RETURN QUERY SELECT prior.id;RETURN;
 END IF;
 PERFORM 1 FROM app.ofw_management WHERE record_id=target AND deleted_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active OFW record not found' USING ERRCODE='42501';END IF;
 IF app.ofw_actor() IS NULL THEN RAISE EXCEPTION 'OFW access denied' USING ERRCODE='42501';END IF;
 INSERT INTO app.ofw_assistance(record_id,request_id,assistance_type,provided_on,details,outcome,actor_id)
 VALUES(target,request,body->>'assistanceType',service_date,body->>'details',nullif(body->>'outcome',''),actor)
 RETURNING ofw_assistance.id INTO new_id;
 INSERT INTO app.audit_logs(actor_kind,actor_user_id,action,entity_type,entity_id,metadata)
 VALUES('USER',actor,'CREATE','ofw_assistance',new_id::text,jsonb_build_object('request_id',request,'record_id',target));
 RETURN QUERY SELECT new_id;
END $$;

CREATE TRIGGER ofw_assistance_immutable BEFORE UPDATE OR DELETE ON app.ofw_assistance
 FOR EACH ROW EXECUTE FUNCTION app.ofw_immutable();
CREATE TRIGGER ofw_assistance_no_truncate BEFORE TRUNCATE ON app.ofw_assistance
 FOR EACH STATEMENT EXECUTE FUNCTION app.ofw_immutable();

ALTER TABLE app.ofw_assistance ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON app.ofw_assistance TO epeso_tupad_runtime;
CREATE POLICY ofw_assistance_read ON app.ofw_assistance FOR SELECT TO epeso_tupad_runtime
 USING((SELECT app.ofw_actor()) IS NOT NULL);
REVOKE ALL ON app.ofw_assistance FROM PUBLIC;
REVOKE ALL ON FUNCTION app.ofw_assistance_write(uuid,uuid,jsonb) FROM PUBLIC;
DO $$ DECLARE r text;BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN('anon','authenticated','service_role','authenticator') LOOP
  EXECUTE format('REVOKE ALL ON app.ofw_assistance FROM %I',r);
  EXECUTE format('REVOKE ALL ON FUNCTION app.ofw_assistance_write(uuid,uuid,jsonb) FROM %I',r);
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION app.ofw_assistance_write(uuid,uuid,jsonb) TO epeso_tupad_runtime;

COMMIT;

-- STAGING CANDIDATE. Apply explicitly after 0002; never from runtime startup.
-- No backfill, reclassification, imports, role creation, or runtime DELETE grants.
CREATE TABLE app.tupad_applicant_trash (
 record_id uuid PRIMARY KEY REFERENCES app.tupad_records(id) ON DELETE RESTRICT,
 deleted_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
 deleted_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
 restored_by uuid REFERENCES app.profiles(id) ON DELETE RESTRICT, restored_at timestamptz,
 CHECK(expires_at=deleted_at+interval '72 hours'),
 CHECK((restored_by IS NULL)=(restored_at IS NULL))
);
CREATE INDEX tupad_trash_expiry_idx ON app.tupad_applicant_trash(expires_at,record_id) WHERE restored_at IS NULL;
CREATE TABLE app.tupad_activity_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), record_id uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
 action text NOT NULL CHECK(action IN ('added','updated','approved','rejected','reopened','deleted','restored','permanently_deleted')),
 record_version integer NOT NULL CHECK(record_version>0), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(record_id,record_version,action)
);
CREATE INDEX tupad_activity_recent_idx ON app.tupad_activity_events(created_at DESC,id);
CREATE TABLE app.tupad_notification_reads (
 user_id uuid NOT NULL REFERENCES app.profiles(id) ON DELETE CASCADE,
 event_id uuid NOT NULL REFERENCES app.tupad_activity_events(id) ON DELETE RESTRICT,
 PRIMARY KEY(user_id,event_id)
);
-- Owner-managed, per-record approval only. Runtime cannot read or write it.
-- Approval must cite an approved retention rule and be newer than this deletion.
CREATE TABLE app.tupad_purge_approvals (
 record_id uuid PRIMARY KEY, approved_by uuid NOT NULL REFERENCES app.profiles(id) ON DELETE RESTRICT,
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(), retention_until timestamptz NOT NULL,
 rule_reference text NOT NULL CHECK(length(btrim(rule_reference)) BETWEEN 3 AND 240), legal_hold boolean NOT NULL DEFAULT true
);
CREATE FUNCTION app.tupad_activity_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'TUPAD activity is append only' USING ERRCODE='42501'; END; $$;
CREATE TRIGGER tupad_activity_no_changes BEFORE UPDATE OR DELETE ON app.tupad_activity_events FOR EACH ROW EXECUTE FUNCTION app.tupad_activity_immutable();
CREATE TRIGGER tupad_activity_no_truncate BEFORE TRUNCATE ON app.tupad_activity_events FOR EACH STATEMENT EXECUTE FUNCTION app.tupad_activity_immutable();
CREATE FUNCTION app.tupad_record_activity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE event_action text;
BEGIN
 IF NEW.participation_kind<>'MANUAL_ENTRY' OR NEW.category<>'Applicants' THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN event_action:='added';
 ELSIF NEW.application_decision IS DISTINCT FROM OLD.application_decision THEN
  event_action:=CASE NEW.application_decision WHEN 'Approved' THEN 'approved' WHEN 'Not Approved' THEN 'rejected' ELSE 'reopened' END;
 ELSIF (to_jsonb(NEW)-ARRAY['version','updated_at','updated_by']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['version','updated_at','updated_by']) THEN event_action:='updated';
 ELSE RETURN NEW; END IF;
 INSERT INTO app.tupad_activity_events(record_id,actor_id,action,record_version) VALUES(NEW.id,NEW.updated_by,event_action,NEW.version);
 RETURN NEW;
END; $$;
CREATE TRIGGER tupad_record_activity AFTER INSERT OR UPDATE ON app.tupad_records FOR EACH ROW EXECUTE FUNCTION app.tupad_record_activity();
-- The existing audited edit transaction covers person-only corrections too.
CREATE FUNCTION app.tupad_edit_activity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO app.tupad_activity_events(record_id,actor_id,action,record_version)
 SELECT r.id,NEW.actor_user_id,'updated',r.version FROM app.tupad_records r
 WHERE r.id::text=NEW.entity_id AND r.participation_kind='MANUAL_ENTRY' AND r.category='Applicants'
 ON CONFLICT(record_id,record_version,action) DO NOTHING;
 RETURN NEW;
END; $$;
CREATE TRIGGER tupad_edit_activity AFTER INSERT ON app.audit_logs FOR EACH ROW
 WHEN (NEW.action='UPDATE' AND NEW.entity_type='tupad_records' AND NEW.metadata->>'source'='tupad_record_edit') EXECUTE FUNCTION app.tupad_edit_activity();
CREATE FUNCTION app.tupad_trash_record_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM app.tupad_applicant_trash t WHERE t.record_id=OLD.id AND t.restored_at IS NULL) THEN
  RAISE EXCEPTION 'Deleted applicants are not editable' USING ERRCODE='42501';
 END IF; RETURN NEW;
END; $$;
CREATE TRIGGER tupad_trash_record_guard BEFORE UPDATE ON app.tupad_records FOR EACH ROW EXECUTE FUNCTION app.tupad_trash_record_guard();
CREATE FUNCTION app.tupad_trash_person_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM app.tupad_records r JOIN app.tupad_applicant_trash t ON t.record_id=r.id WHERE r.person_id=OLD.id AND t.restored_at IS NULL) THEN
  RAISE EXCEPTION 'Deleted applicant information is protected' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER tupad_trash_person_guard BEFORE UPDATE ON app.tupad_people FOR EACH ROW EXECUTE FUNCTION app.tupad_trash_person_guard();
CREATE FUNCTION app.tupad_assert_trash_actor(actor uuid,permission_key text) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM app.profiles p JOIN app.roles r ON r.id=p.role_id
  WHERE p.id=actor AND p.account_status='ACTIVE' AND r.is_system AND r.key IN ('ADMIN','SUPER_ADMIN')
  AND (r.key='SUPER_ADMIN' OR EXISTS(SELECT 1 FROM app.user_program_assignments a WHERE a.user_id=p.id AND a.program_key='TUPAD'))
  AND EXISTS(SELECT 1 FROM app.role_permissions rp JOIN app.permissions pe ON pe.id=rp.permission_id WHERE rp.role_id=r.id AND pe.key=permission_key)
  AND EXISTS(SELECT 1 FROM app.role_permissions rp JOIN app.permissions pe ON pe.id=rp.permission_id WHERE rp.role_id=r.id AND pe.key='tupad.view'))
 THEN RAISE EXCEPTION 'TUPAD action denied' USING ERRCODE='42501'; END IF;
END; $$;
CREATE FUNCTION app.tupad_move_applicant(actor uuid,target uuid,expected_version integer,restore boolean)
RETURNS TABLE(id uuid,version integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rec app.tupad_records%ROWTYPE; trash app.tupad_applicant_trash%ROWTYPE; moment timestamptz; v integer;
BEGIN
 PERFORM app.tupad_assert_trash_actor(actor,CASE WHEN restore THEN 'tupad.restore' ELSE 'tupad.archive' END);
 PERFORM 1 FROM app.profiles WHERE profiles.id=actor FOR SHARE;
 SELECT * INTO rec FROM app.tupad_records WHERE tupad_records.id=target FOR UPDATE;
 IF NOT FOUND OR rec.version<>expected_version OR rec.participation_kind<>'MANUAL_ENTRY' OR rec.category<>'Applicants' OR rec.application_decision='Approved' THEN
  RAISE EXCEPTION 'Applicant changed or is protected' USING ERRCODE='40001'; END IF;
 SELECT * INTO trash FROM app.tupad_applicant_trash WHERE record_id=target FOR UPDATE;
 moment:=clock_timestamp();
 IF restore THEN
  IF trash.record_id IS NULL OR trash.restored_at IS NOT NULL OR moment>=trash.expires_at THEN RAISE EXCEPTION 'Recovery unavailable' USING ERRCODE='40001'; END IF;
  UPDATE app.tupad_applicant_trash SET restored_by=actor,restored_at=moment WHERE record_id=target;
 ELSE
  IF trash.record_id IS NOT NULL AND trash.restored_at IS NULL THEN RAISE EXCEPTION 'Already deleted' USING ERRCODE='40001'; END IF;
 END IF;
 UPDATE app.tupad_records SET updated_by=actor WHERE tupad_records.id=target RETURNING tupad_records.version INTO v;
 IF NOT restore THEN
  INSERT INTO app.tupad_applicant_trash(record_id,deleted_by,deleted_at,expires_at) VALUES(target,actor,moment,moment+interval '72 hours')
  ON CONFLICT(record_id) DO UPDATE SET deleted_by=actor,deleted_at=moment,expires_at=moment+interval '72 hours',restored_by=NULL,restored_at=NULL;
 END IF;
 INSERT INTO app.audit_logs(actor_kind,actor_user_id,action,entity_type,entity_id,metadata)
 VALUES('USER',actor,CASE WHEN restore THEN 'RESTORE' ELSE 'ARCHIVE' END,'tupad_records',target::text,jsonb_build_object('source','tupad_lifecycle','version',v));
 INSERT INTO app.tupad_activity_events(record_id,actor_id,action,record_version)
 VALUES(target,actor,CASE WHEN restore THEN 'restored' ELSE 'deleted' END,v);
 RETURN QUERY SELECT target,v;
END; $$;
CREATE FUNCTION app.tupad_process_expired_applicants(batch_limit integer DEFAULT 100)
RETURNS TABLE(permanently_deleted integer,held integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item record; purged integer:=0; blocked integer:=0;
BEGIN
 IF batch_limit<1 OR batch_limit>100 THEN RAISE EXCEPTION 'Invalid batch limit' USING ERRCODE='22003'; END IF;
 FOR item IN SELECT r.id,r.person_id,r.version,t.deleted_at FROM app.tupad_records r
 JOIN app.tupad_applicant_trash t ON t.record_id=r.id
 WHERE t.restored_at IS NULL AND t.expires_at<=clock_timestamp() AND r.participation_kind='MANUAL_ENTRY' AND r.category='Applicants' AND r.application_decision IS DISTINCT FROM 'Approved'
 ORDER BY CASE WHEN EXISTS(SELECT 1 FROM app.tupad_purge_approvals a WHERE a.record_id=r.id AND NOT a.legal_hold AND a.approved_at>=t.deleted_at AND a.retention_until<=clock_timestamp())
 AND NOT EXISTS(SELECT 1 FROM app.tupad_application_decisions d WHERE d.record_id=r.id) THEN 0 ELSE 1 END,t.expires_at,r.id LIMIT batch_limit FOR UPDATE OF r SKIP LOCKED LOOP
  -- Existing decision history and provider FKs always win over a purge request.
  IF EXISTS(SELECT 1 FROM app.tupad_application_decisions d WHERE d.record_id=item.id)
   OR NOT EXISTS(SELECT 1 FROM app.tupad_purge_approvals a JOIN app.profiles p ON p.id=a.approved_by JOIN app.roles role ON role.id=p.role_id
    WHERE a.record_id=item.id AND NOT a.legal_hold AND a.approved_at>=item.deleted_at AND a.retention_until<=clock_timestamp()
     AND p.account_status='ACTIVE' AND role.key IN ('ADMIN','SUPER_ADMIN')) THEN blocked:=blocked+1; CONTINUE; END IF;
  BEGIN
   PERFORM 1 FROM app.tupad_purge_approvals a WHERE a.record_id=item.id FOR SHARE;
   -- Recheck the owner-managed approval under its lock.
   IF NOT EXISTS(SELECT 1 FROM app.tupad_purge_approvals a WHERE a.record_id=item.id AND NOT a.legal_hold AND a.approved_at>=item.deleted_at AND a.retention_until<=clock_timestamp()) THEN blocked:=blocked+1;CONTINUE;END IF;
   PERFORM app.tupad_assert_trash_actor(a.approved_by,'tupad.archive') FROM app.tupad_purge_approvals a WHERE a.record_id=item.id;
   INSERT INTO app.audit_logs(actor_kind,action,entity_type,entity_id,metadata) VALUES('SYSTEM','DELETE','tupad_records',item.id::text,jsonb_build_object('source','approved_tupad_retention','version',item.version));
   INSERT INTO app.tupad_activity_events(record_id,actor_id,action,record_version)
    SELECT item.id,approved_by,'permanently_deleted',item.version FROM app.tupad_purge_approvals WHERE record_id=item.id;
   DELETE FROM app.tupad_applicant_trash WHERE record_id=item.id;
   DELETE FROM app.tupad_records WHERE tupad_records.id=item.id;
   DELETE FROM app.tupad_people p WHERE p.id=item.person_id AND NOT EXISTS(SELECT 1 FROM app.tupad_records r WHERE r.person_id=p.id);
   purged:=purged+1;
  EXCEPTION WHEN foreign_key_violation OR insufficient_privilege THEN blocked:=blocked+1;
  END;
 END LOOP;
 RETURN QUERY SELECT purged,blocked;
END; $$;
REVOKE ALL ON app.tupad_applicant_trash,app.tupad_activity_events,app.tupad_notification_reads,app.tupad_purge_approvals FROM PUBLIC;
REVOKE ALL ON FUNCTION app.tupad_activity_immutable(),app.tupad_record_activity(),app.tupad_edit_activity(),app.tupad_trash_record_guard(),app.tupad_trash_person_guard(),app.tupad_assert_trash_actor(uuid,text),app.tupad_move_applicant(uuid,uuid,integer,boolean),app.tupad_process_expired_applicants(integer) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='epeso_tupad_runtime') THEN
  GRANT SELECT(record_id,deleted_by,deleted_at,expires_at,restored_by,restored_at) ON app.tupad_applicant_trash TO epeso_tupad_runtime;
  GRANT SELECT(id,record_id,actor_id,action,record_version,created_at) ON app.tupad_activity_events TO epeso_tupad_runtime;
  GRANT SELECT(user_id,event_id),INSERT(user_id,event_id) ON app.tupad_notification_reads TO epeso_tupad_runtime;
  GRANT EXECUTE ON FUNCTION app.tupad_move_applicant(uuid,uuid,integer,boolean),app.tupad_process_expired_applicants(integer) TO epeso_tupad_runtime;
 END IF;
END; $$;

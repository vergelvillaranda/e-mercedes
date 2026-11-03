-- Operator-reviewed setup ONLY. Do not run automatically or from application startup.
-- Creates no records, imports no data, and changes no business-table definitions.
-- Set this role's password privately in Supabase; never commit credentials.
-- Review the target database and approve these privilege changes before executing.
BEGIN;
CREATE ROLE epeso_tupad_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
DO $$ BEGIN EXECUTE format('GRANT CONNECT ON DATABASE %I TO epeso_tupad_runtime',current_database()); END $$;
GRANT USAGE ON SCHEMA app TO epeso_tupad_runtime;
GRANT USAGE ON TYPE app.tupad_status, app.account_status TO epeso_tupad_runtime;
-- Explicit read columns: later schema additions are not automatically disclosed.
GRANT SELECT(id,full_name,username,position_id,role_id,account_status,last_login_at,created_at,updated_at) ON app.profiles TO epeso_tupad_runtime;
GRANT SELECT(id,key,name,description,is_system,created_at,updated_at) ON app.roles TO epeso_tupad_runtime;
GRANT SELECT(id,key) ON app.permissions TO epeso_tupad_runtime;
GRANT SELECT(role_id,permission_id) ON app.role_permissions TO epeso_tupad_runtime;
GRANT SELECT(user_id,program_key) ON app.user_program_assignments TO epeso_tupad_runtime;
-- PostgreSQL row locks require an UPDATE privilege; only login bookkeeping is writable.
GRANT UPDATE(last_login_at) ON app.profiles TO epeso_tupad_runtime;
-- The existing Drizzle audit insert names every current column, including defaults.
-- Audit SELECT/UPDATE/DELETE privileges are deliberately absent.
GRANT INSERT(id,actor_kind,actor_user_id,action,entity_type,entity_id,old_values,new_values,metadata,ip_address,user_agent,created_at)
  ON app.audit_logs TO epeso_tupad_runtime;
GRANT SELECT(id,first_name,middle_name,last_name,extension_name,sex,birthdate,contact,street,barangay,municipality,province,dependent)
  ON app.tupad_people TO epeso_tupad_runtime;
GRANT SELECT(id,person_id,batch_id,year,category,participation_kind,workflow_status,application_decision,tupad_id,days_worked,daily_wage,total_amount,
  submission_id,source_file,source_sheet,source_row,validation_disposition,validation_issues,version,created_at)
  ON app.tupad_records TO epeso_tupad_runtime;
GRANT SELECT(id,year,label,official_batch_number) ON app.tupad_batches TO epeso_tupad_runtime;
GRANT SELECT(request_id,record_id,from_decision,to_decision,reason,actor_id,record_version,created_at) ON app.tupad_application_decisions TO epeso_tupad_runtime;
GRANT SELECT(user_id) ON app.tupad_creator_authorizations TO epeso_tupad_runtime;
GRANT SELECT(user_id,capability) ON app.tupad_reviewer_authorizations TO epeso_tupad_runtime;
GRANT INSERT(first_name,middle_name,last_name,extension_name,sex,birthdate,contact,street,barangay,municipality,province,created_by)
  ON app.tupad_people TO epeso_tupad_runtime;
GRANT UPDATE(first_name,middle_name,last_name,extension_name,sex,birthdate,contact,street,barangay,municipality,province,updated_at)
  ON app.tupad_people TO epeso_tupad_runtime;
GRANT INSERT(person_id,batch_id,year,category,participation_kind,workflow_status,tupad_id,days_worked,daily_wage,total_amount,submission_id,
  validation_disposition,validation_issues,created_by,updated_by,application_decision) ON app.tupad_records TO epeso_tupad_runtime;
GRANT UPDATE(tupad_id,days_worked,daily_wage,total_amount,workflow_status,application_decision,updated_by)
  ON app.tupad_records TO epeso_tupad_runtime;
GRANT INSERT(request_id,record_id,from_decision,to_decision,reason,actor_id,record_version)
  ON app.tupad_application_decisions TO epeso_tupad_runtime;
COMMIT;

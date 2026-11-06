-- Explicit approval required. SELECT only; no data changes, role creation or migrations.
BEGIN;
GRANT SELECT(id,full_name,username,role_id,account_status) ON app.profiles TO epeso_tupad_reader;
GRANT SELECT(id,key,name,is_system) ON app.roles TO epeso_tupad_reader;
GRANT SELECT(role_id,permission_id) ON app.role_permissions TO epeso_tupad_reader;
GRANT SELECT(id,key) ON app.permissions TO epeso_tupad_reader;
GRANT SELECT(user_id,program_key) ON app.user_program_assignments TO epeso_tupad_reader;
COMMIT;

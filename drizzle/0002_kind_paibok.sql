CREATE TABLE "app"."cdsp_participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"surname" varchar(160) NOT NULL,
	"first_name" varchar(160) NOT NULL,
	"middle_name" varchar(160),
	"suffix" varchar(40),
	"date_of_birth" date NOT NULL,
	"place_of_birth" varchar(240),
	"sex" varchar(80) NOT NULL,
	"religion" varchar(160),
	"civil_status" varchar(40),
	"house_street_village" varchar(240),
	"barangay" varchar(120),
	"municipality_city" varchar(120),
	"province" varchar(120),
	"tin" varchar(80),
	"height" varchar(40),
	"gsis_sss_id" varchar(100),
	"pag_ibig_number" varchar(100),
	"phil_health_number" varchar(100),
	"email" varchar(254),
	"landline" varchar(80),
	"cellphone" varchar(80),
	"disabilities" jsonb NOT NULL,
	"disability_other" text,
	"employment_status" varchar(40),
	"employment_type" varchar(80),
	"employment_country" varchar(120),
	"employment_other" text,
	"actively_looking_for_work" boolean,
	"looking_for_work_duration" varchar(120),
	"willing_to_work_immediately" boolean,
	"available_when" varchar(120),
	"four_ps_beneficiary" boolean,
	"four_ps_household_id" varchar(120),
	"preferred_occupations" jsonb NOT NULL,
	"preferred_local_locations" jsonb NOT NULL,
	"preferred_overseas_countries" jsonb NOT NULL,
	"expected_salary_range" varchar(160),
	"passport_number" varchar(100),
	"passport_expiry" date,
	"language_proficiency" jsonb NOT NULL,
	"educational_background" jsonb NOT NULL,
	"technical_training" jsonb NOT NULL,
	"civil_service_eligibilities" jsonb NOT NULL,
	"professional_licenses" jsonb NOT NULL,
	"work_experiences" jsonb NOT NULL,
	"other_skills" jsonb NOT NULL,
	"applicant_consent" boolean,
	"applicant_consent_date" date,
	"peso_eligible_programs" jsonb NOT NULL,
	"peso_other_programs" text,
	"assessed_by" varchar(200),
	"assessment_date" date,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cdsp_participants_submission_unique" UNIQUE("submission_id"),
	CONSTRAINT "cdsp_participants_surname_nonempty" CHECK (btrim("app"."cdsp_participants"."surname") <> ''),
	CONSTRAINT "cdsp_participants_first_name_nonempty" CHECK (btrim("app"."cdsp_participants"."first_name") <> ''),
	CONSTRAINT "cdsp_participants_sex_nonempty" CHECK (btrim("app"."cdsp_participants"."sex") <> ''),
	CONSTRAINT "cdsp_participants_date_of_birth_check" CHECK ("app"."cdsp_participants"."date_of_birth" >= DATE '0001-01-01' AND "app"."cdsp_participants"."date_of_birth" <= DATE '9999-12-31'),
	CONSTRAINT "cdsp_participants_version_check" CHECK ("app"."cdsp_participants"."version" > 0),
	CONSTRAINT "cdsp_participants_deleted_actor_check" CHECK (("app"."cdsp_participants"."deleted_at" IS NULL) = ("app"."cdsp_participants"."deleted_by" IS NULL)),
	CONSTRAINT "cdsp_participants_repeat_limits" CHECK (
        jsonb_typeof("app"."cdsp_participants"."disabilities") = 'array'
        AND jsonb_typeof("app"."cdsp_participants"."preferred_occupations") = 'array'
        AND jsonb_array_length("app"."cdsp_participants"."preferred_occupations") <= 4
        AND jsonb_typeof("app"."cdsp_participants"."preferred_local_locations") = 'array'
        AND jsonb_array_length("app"."cdsp_participants"."preferred_local_locations") <= 3
        AND jsonb_typeof("app"."cdsp_participants"."preferred_overseas_countries") = 'array'
        AND jsonb_array_length("app"."cdsp_participants"."preferred_overseas_countries") <= 3
        AND jsonb_typeof("app"."cdsp_participants"."language_proficiency") = 'object'
        AND jsonb_typeof("app"."cdsp_participants"."educational_background") = 'array'
        AND jsonb_array_length("app"."cdsp_participants"."educational_background") = 4
        AND jsonb_typeof("app"."cdsp_participants"."technical_training") = 'array'
        AND jsonb_array_length("app"."cdsp_participants"."technical_training") <= 3
        AND jsonb_typeof("app"."cdsp_participants"."civil_service_eligibilities") = 'array'
        AND jsonb_array_length("app"."cdsp_participants"."civil_service_eligibilities") <= 2
        AND jsonb_typeof("app"."cdsp_participants"."professional_licenses") = 'array'
        AND jsonb_array_length("app"."cdsp_participants"."professional_licenses") <= 2
        AND jsonb_typeof("app"."cdsp_participants"."work_experiences") = 'array'
        AND jsonb_typeof("app"."cdsp_participants"."other_skills") = 'object'
        AND jsonb_typeof("app"."cdsp_participants"."peso_eligible_programs") = 'array'
      )
);
--> statement-breakpoint
CREATE TABLE "app"."cdsp_schools" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(240) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cdsp_schools_name_nonempty" CHECK (btrim("app"."cdsp_schools"."name") <> '')
);
--> statement-breakpoint
ALTER TABLE "app"."user_program_assignments" DROP CONSTRAINT "user_program_assignments_program_key";--> statement-breakpoint
ALTER TABLE "app"."cdsp_participants" ADD CONSTRAINT "cdsp_participants_school_id_cdsp_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "app"."cdsp_schools"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."cdsp_participants" ADD CONSTRAINT "cdsp_participants_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."cdsp_participants" ADD CONSTRAINT "cdsp_participants_updated_by_profiles_id_fk" FOREIGN KEY ("updated_by") REFERENCES "app"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."cdsp_participants" ADD CONSTRAINT "cdsp_participants_deleted_by_profiles_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "app"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cdsp_participants_school_created_idx" ON "app"."cdsp_participants" USING btree ("school_id","created_at","id");--> statement-breakpoint
CREATE INDEX "cdsp_participants_school_name_idx" ON "app"."cdsp_participants" USING btree ("school_id","surname","first_name","id");--> statement-breakpoint
CREATE INDEX "cdsp_schools_name_idx" ON "app"."cdsp_schools" USING btree ("name","id");--> statement-breakpoint
ALTER TABLE "app"."user_program_assignments" ADD CONSTRAINT "user_program_assignments_program_key" CHECK ("app"."user_program_assignments"."program_key" IN ('JOB_FAIRS', 'TUPAD', 'SPES', 'LIVELIHOOD', 'OFW', 'TESDA', 'JOB_SEEKERS', 'JOB_REFERRALS', 'CDSP', 'GIP', 'ARTA'));
--> statement-breakpoint
CREATE FUNCTION "app"."guard_cdsp_participant_update"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF ROW(NEW.id, NEW.school_id, NEW.submission_id, NEW.created_by, NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id, OLD.school_id, OLD.submission_id, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'Immutable CDSP participant identity' USING ERRCODE = '42501';
  END IF;
  IF NEW.deleted_at IS NOT NULL
    AND ROW(NEW.deleted_at, NEW.deleted_by) IS DISTINCT FROM ROW(OLD.deleted_at, OLD.deleted_by)
    AND NEW.deleted_by IS DISTINCT FROM NEW.updated_by THEN
    RAISE EXCEPTION 'CDSP participant archive actor mismatch' USING ERRCODE = '42501';
  END IF;
  NEW.version := OLD.version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "cdsp_participants_guard_update" BEFORE UPDATE ON "app"."cdsp_participants"
FOR EACH ROW EXECUTE FUNCTION "app"."guard_cdsp_participant_update"();
--> statement-breakpoint
REVOKE ALL ON TABLE "app"."cdsp_schools", "app"."cdsp_participants" FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "app"."guard_cdsp_participant_update"() FROM PUBLIC;
--> statement-breakpoint
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_catalog.pg_roles
    WHERE rolname IN ('anon', 'authenticated', 'service_role', 'authenticator') LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.cdsp_schools, app.cdsp_participants FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION app.guard_cdsp_participant_update() FROM %I', api_role);
  END LOOP;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON TABLE "app"."cdsp_schools", "app"."cdsp_participants" FROM epeso_cdsp_runtime;
--> statement-breakpoint
GRANT SELECT ("id", "name", "created_at") ON TABLE "app"."cdsp_schools" TO epeso_cdsp_runtime;
--> statement-breakpoint
GRANT INSERT ("name") ON TABLE "app"."cdsp_schools" TO epeso_cdsp_runtime;
--> statement-breakpoint
GRANT SELECT (
  "id", "school_id", "submission_id", "surname", "first_name", "middle_name", "suffix",
  "date_of_birth", "place_of_birth", "sex", "religion", "civil_status",
  "house_street_village", "barangay", "municipality_city", "province", "tin", "height",
  "gsis_sss_id", "pag_ibig_number", "phil_health_number", "email", "landline", "cellphone",
  "disabilities", "disability_other", "employment_status", "employment_type",
  "employment_country", "employment_other", "actively_looking_for_work",
  "looking_for_work_duration", "willing_to_work_immediately", "available_when",
  "four_ps_beneficiary", "four_ps_household_id", "preferred_occupations",
  "preferred_local_locations", "preferred_overseas_countries", "expected_salary_range",
  "passport_number", "passport_expiry", "language_proficiency", "educational_background",
  "technical_training", "civil_service_eligibilities", "professional_licenses",
  "work_experiences", "other_skills", "applicant_consent", "applicant_consent_date",
  "peso_eligible_programs", "peso_other_programs", "assessed_by", "assessment_date",
  "version", "created_by", "updated_by", "deleted_at", "deleted_by", "created_at", "updated_at"
) ON TABLE "app"."cdsp_participants" TO epeso_cdsp_runtime;
--> statement-breakpoint
GRANT INSERT (
  "school_id", "submission_id", "surname", "first_name", "middle_name", "suffix",
  "date_of_birth", "place_of_birth", "sex", "religion", "civil_status",
  "house_street_village", "barangay", "municipality_city", "province", "tin", "height",
  "gsis_sss_id", "pag_ibig_number", "phil_health_number", "email", "landline", "cellphone",
  "disabilities", "disability_other", "employment_status", "employment_type",
  "employment_country", "employment_other", "actively_looking_for_work",
  "looking_for_work_duration", "willing_to_work_immediately", "available_when",
  "four_ps_beneficiary", "four_ps_household_id", "preferred_occupations",
  "preferred_local_locations", "preferred_overseas_countries", "expected_salary_range",
  "passport_number", "passport_expiry", "language_proficiency", "educational_background",
  "technical_training", "civil_service_eligibilities", "professional_licenses",
  "work_experiences", "other_skills", "applicant_consent", "applicant_consent_date",
  "peso_eligible_programs", "peso_other_programs", "assessed_by", "assessment_date",
  "created_by", "updated_by"
) ON TABLE "app"."cdsp_participants" TO epeso_cdsp_runtime;
--> statement-breakpoint
GRANT UPDATE (
  "surname", "first_name", "middle_name", "suffix", "date_of_birth", "place_of_birth",
  "sex", "religion", "civil_status", "house_street_village", "barangay",
  "municipality_city", "province", "tin", "height", "gsis_sss_id", "pag_ibig_number",
  "phil_health_number", "email", "landline", "cellphone", "disabilities",
  "disability_other", "employment_status", "employment_type", "employment_country",
  "employment_other", "actively_looking_for_work", "looking_for_work_duration",
  "willing_to_work_immediately", "available_when", "four_ps_beneficiary",
  "four_ps_household_id", "preferred_occupations", "preferred_local_locations",
  "preferred_overseas_countries", "expected_salary_range", "passport_number",
  "passport_expiry", "language_proficiency", "educational_background", "technical_training",
  "civil_service_eligibilities", "professional_licenses", "work_experiences", "other_skills",
  "applicant_consent", "applicant_consent_date", "peso_eligible_programs",
  "peso_other_programs", "assessed_by", "assessment_date", "updated_by", "deleted_at",
  "deleted_by"
) ON TABLE "app"."cdsp_participants" TO epeso_cdsp_runtime;
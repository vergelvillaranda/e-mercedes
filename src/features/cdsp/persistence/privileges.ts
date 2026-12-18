/** Candidate capabilities. No table-wide DELETE, ownership or future-table grants.
 * SQL capabilities are not end-user authorization; service checks remain vital.
 */
export const CDSP_RUNTIME_COLUMNS = {
  select: ["id", "record_number", "activity_date", "school", "participants", "version", "deleted_at"],
  insert: ["submission_id", "record_number", "activity_date", "school", "participants", "created_by", "updated_by"],
  update: ["activity_date", "school", "participants", "updated_by", "deleted_at", "deleted_by"],
} as const;

export const CDSP_SCHOOL_RUNTIME_COLUMNS = {
  select: ["id", "name", "created_at"],
  insert: ["name"],
} as const;

export const CDSP_PARTICIPANT_RUNTIME_COLUMNS = {
  select: [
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
    "version", "created_by", "updated_by", "deleted_at", "deleted_by", "created_at", "updated_at",
  ],
  insert: [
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
    "created_by", "updated_by",
  ],
  update: [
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
    "deleted_by",
  ],
} as const;

import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  boolean,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { appSchema, createdAt, timestamps } from "./common";
import { profiles } from "./profiles";

export type CdspLanguageSkill = {
  read: boolean;
  write: boolean;
  speak: boolean;
  understand: boolean;
};

export type CdspLanguageProficiency = {
  english: CdspLanguageSkill;
  filipino: CdspLanguageSkill;
  other: CdspLanguageSkill & { name: string | null };
};

export type CdspEducationEntry = {
  level: "Elementary" | "Secondary" | "Tertiary" | "Graduate studies";
  school: string | null;
  course: string | null;
  yearGraduated: string | null;
  levelIfUndergraduate: string | null;
  yearLastAttended: string | null;
  awardsReceived: string | null;
};

export type CdspTrainingEntry = {
  course: string | null;
  durationFrom: string | null;
  durationTo: string | null;
  institution: string | null;
  certificatesReceived: string | null;
};

export type CdspCivilServiceEligibility = {
  name: string | null;
  rating: string | null;
  examDate: string | null;
};

export type CdspProfessionalLicense = {
  name: string | null;
  validUntil: string | null;
};

export type CdspWorkExperience = {
  company: string | null;
  address: string | null;
  position: string | null;
  dateFrom: string | null;
  dateTo: string | null;
  status: string | null;
};

export type CdspOtherSkills = {
  selected: string[];
  other: string | null;
};

export const cdspSchools = appSchema.table(
  "cdsp_schools",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 240 }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    check("cdsp_schools_name_nonempty", sql`btrim(${table.name}) <> ''`),
    index("cdsp_schools_name_idx").on(table.name, table.id),
  ],
);

export const cdspParticipants = appSchema.table(
  "cdsp_participants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => cdspSchools.id, { onDelete: "restrict" }),
    submissionId: uuid("submission_id").notNull(),
    surname: varchar("surname", { length: 160 }).notNull(),
    firstName: varchar("first_name", { length: 160 }).notNull(),
    middleName: varchar("middle_name", { length: 160 }),
    suffix: varchar("suffix", { length: 40 }),
    dateOfBirth: date("date_of_birth", { mode: "string" }).notNull(),
    placeOfBirth: varchar("place_of_birth", { length: 240 }),
    sex: varchar("sex", { length: 80 }).notNull(),
    religion: varchar("religion", { length: 160 }),
    civilStatus: varchar("civil_status", { length: 40 }),
    houseStreetVillage: varchar("house_street_village", { length: 240 }),
    barangay: varchar("barangay", { length: 120 }),
    municipalityCity: varchar("municipality_city", { length: 120 }),
    province: varchar("province", { length: 120 }),
    tin: varchar("tin", { length: 80 }),
    height: varchar("height", { length: 40 }),
    gsisSssId: varchar("gsis_sss_id", { length: 100 }),
    pagIbigNumber: varchar("pag_ibig_number", { length: 100 }),
    philHealthNumber: varchar("phil_health_number", { length: 100 }),
    email: varchar("email", { length: 254 }),
    landline: varchar("landline", { length: 80 }),
    cellphone: varchar("cellphone", { length: 80 }),
    disabilities: jsonb("disabilities").$type<string[]>().notNull(),
    disabilityOther: text("disability_other"),
    employmentStatus: varchar("employment_status", { length: 40 }),
    employmentType: varchar("employment_type", { length: 80 }),
    employmentCountry: varchar("employment_country", { length: 120 }),
    employmentOther: text("employment_other"),
    activelyLookingForWork: boolean("actively_looking_for_work"),
    lookingForWorkDuration: varchar("looking_for_work_duration", { length: 120 }),
    willingToWorkImmediately: boolean("willing_to_work_immediately"),
    availableWhen: varchar("available_when", { length: 120 }),
    fourPsBeneficiary: boolean("four_ps_beneficiary"),
    fourPsHouseholdId: varchar("four_ps_household_id", { length: 120 }),
    preferredOccupations: jsonb("preferred_occupations").$type<string[]>().notNull(),
    preferredLocalLocations: jsonb("preferred_local_locations").$type<string[]>().notNull(),
    preferredOverseasCountries: jsonb("preferred_overseas_countries").$type<string[]>().notNull(),
    expectedSalaryRange: varchar("expected_salary_range", { length: 160 }),
    passportNumber: varchar("passport_number", { length: 100 }),
    passportExpiry: date("passport_expiry", { mode: "string" }),
    languageProficiency: jsonb("language_proficiency")
      .$type<CdspLanguageProficiency>()
      .notNull(),
    educationalBackground: jsonb("educational_background")
      .$type<CdspEducationEntry[]>()
      .notNull(),
    technicalTraining: jsonb("technical_training")
      .$type<CdspTrainingEntry[]>()
      .notNull(),
    civilServiceEligibilities: jsonb("civil_service_eligibilities")
      .$type<CdspCivilServiceEligibility[]>()
      .notNull(),
    professionalLicenses: jsonb("professional_licenses")
      .$type<CdspProfessionalLicense[]>()
      .notNull(),
    workExperiences: jsonb("work_experiences").$type<CdspWorkExperience[]>().notNull(),
    otherSkills: jsonb("other_skills").$type<CdspOtherSkills>().notNull(),
    applicantConsent: boolean("applicant_consent"),
    applicantConsentDate: date("applicant_consent_date", { mode: "string" }),
    pesoEligiblePrograms: jsonb("peso_eligible_programs")
      .$type<string[]>()
      .notNull(),
    pesoOtherPrograms: text("peso_other_programs"),
    assessedBy: varchar("assessed_by", { length: 200 }),
    assessmentDate: date("assessment_date", { mode: "string" }),
    version: integer("version").default(1).notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "date" }),
    deletedBy: uuid("deleted_by").references(() => profiles.id, {
      onDelete: "restrict",
    }),
    ...timestamps(),
  },
  (table) => [
    check("cdsp_participants_surname_nonempty", sql`btrim(${table.surname}) <> ''`),
    check("cdsp_participants_first_name_nonempty", sql`btrim(${table.firstName}) <> ''`),
    check("cdsp_participants_sex_nonempty", sql`btrim(${table.sex}) <> ''`),
    check(
      "cdsp_participants_date_of_birth_check",
      sql`${table.dateOfBirth} >= DATE '0001-01-01' AND ${table.dateOfBirth} <= DATE '9999-12-31'`,
    ),
    check(
      "cdsp_participants_version_check",
      sql`${table.version} > 0`,
    ),
    check(
      "cdsp_participants_deleted_actor_check",
      sql`(${table.deletedAt} IS NULL) = (${table.deletedBy} IS NULL)`,
    ),
    check(
      "cdsp_participants_repeat_limits",
      sql`
        jsonb_typeof(${table.disabilities}) = 'array'
        AND jsonb_typeof(${table.preferredOccupations}) = 'array'
        AND jsonb_array_length(${table.preferredOccupations}) <= 4
        AND jsonb_typeof(${table.preferredLocalLocations}) = 'array'
        AND jsonb_array_length(${table.preferredLocalLocations}) <= 3
        AND jsonb_typeof(${table.preferredOverseasCountries}) = 'array'
        AND jsonb_array_length(${table.preferredOverseasCountries}) <= 3
        AND jsonb_typeof(${table.languageProficiency}) = 'object'
        AND jsonb_typeof(${table.educationalBackground}) = 'array'
        AND jsonb_array_length(${table.educationalBackground}) = 4
        AND jsonb_typeof(${table.technicalTraining}) = 'array'
        AND jsonb_array_length(${table.technicalTraining}) <= 3
        AND jsonb_typeof(${table.civilServiceEligibilities}) = 'array'
        AND jsonb_array_length(${table.civilServiceEligibilities}) <= 2
        AND jsonb_typeof(${table.professionalLicenses}) = 'array'
        AND jsonb_array_length(${table.professionalLicenses}) <= 2
        AND jsonb_typeof(${table.workExperiences}) = 'array'
        AND jsonb_typeof(${table.otherSkills}) = 'object'
        AND jsonb_typeof(${table.pesoEligiblePrograms}) = 'array'
      `,
    ),
    unique("cdsp_participants_submission_unique").on(table.submissionId),
    index("cdsp_participants_school_created_idx").on(
      table.schoolId,
      table.createdAt,
      table.id,
    ),
    index("cdsp_participants_school_name_idx").on(
      table.schoolId,
      table.surname,
      table.firstName,
      table.id,
    ),
  ],
);

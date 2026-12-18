import { z } from "zod";
import type { cdspParticipants } from "@/db/schema";

const optionalText = z
  .string()
  .trim()
  .max(1000)
  .transform((value) => (value === "" ? null : value));
const optionalDate = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || value === "NA" || z.iso.date().safeParse(value).success,
    "Use YYYY-MM-DD or NA.",
  )
  .transform((value) => (value === "" || value === "NA" ? null : value));
const optionalMonth = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || value === "NA" ||
      /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ||
      /^(0[1-9]|1[0-2])\/\d{4}$/.test(value),
    "Use MM/YYYY, YYYY-MM or NA.",
  )
  .transform((value) => {
    if (value === "" || value === "NA") return null;
    const monthFirst = /^(\d{2})\/(\d{4})$/.exec(value);
    return monthFirst ? `${monthFirst[2]}-${monthFirst[1]}` : value;
  });
const optionalBoolean = z.boolean().nullable();
const yesNo = z.union([z.literal("yes"), z.literal("no"), z.literal("")]);
const blankableList = (limit: number) =>
  z
    .array(optionalText)
    .max(limit)
    .transform((values) => values.filter((value): value is string => value !== null));

const languageSkill = z.strictObject({
  read: z.boolean(),
  write: z.boolean(),
  speak: z.boolean(),
  understand: z.boolean(),
});

const education = z.strictObject({
  level: z.enum(["Elementary", "Secondary", "Tertiary", "Graduate studies"]),
  school: optionalText,
  course: optionalText,
  yearGraduated: optionalText,
  levelIfUndergraduate: optionalText,
  yearLastAttended: optionalText,
  awardsReceived: optionalText,
});

const training = z.strictObject({
  course: optionalText,
  durationFrom: optionalMonth,
  durationTo: optionalMonth,
  institution: optionalText,
  certificatesReceived: optionalText,
});

const civilServiceEligibility = z.strictObject({
  name: optionalText,
  rating: optionalText,
  examDate: optionalDate,
});

const professionalLicense = z.strictObject({
  name: optionalText,
  validUntil: optionalDate,
});

const workExperience = z.strictObject({
  company: optionalText,
  address: optionalText,
  position: optionalText,
  dateFrom: optionalMonth,
  dateTo: optionalMonth,
  status: z.enum(["Permanent", "Contractual", "Part-time", "Probationary", "NA", ""]).transform(
    (value) => (value === "" ? null : value),
  ),
});

const skills = [
  "auto mechanic",
  "beautician",
  "carpentry work",
  "computer literate",
  "domestic chores",
  "driver",
  "electrician",
  "embroidery",
  "gardening",
  "masonry",
  "painter/artist",
  "painting jobs",
  "photography",
  "plumbing",
  "sewing dresses",
  "stenography",
  "tailoring",
] as const;

const eligiblePrograms = ["SPES", "GIP", "TUPAD", "JobStart"] as const;

const workExperienceList = z
  .array(workExperience)
  .transform((rows) =>
    rows
      .filter((row) => Object.values(row).some((value) => value !== null))
      .sort((a, b) => (b.dateFrom ?? "").localeCompare(a.dateFrom ?? "")),
  );

export const cdspParticipantValuesSchema = z.strictObject({
  surname: z.string().trim().min(1).max(160),
  firstName: z.string().trim().min(1).max(160),
  middleName: optionalText,
  suffix: optionalText,
  dateOfBirth: z.string().trim().refine(
    (value) => z.iso.date().safeParse(value).success,
    "Enter a valid date of birth.",
  ),
  placeOfBirth: optionalText,
  sex: z.string().trim().min(1).max(80),
  religion: optionalText,
  civilStatus: z.enum(["Single", "Married", "Widowed", "Separated", "Live-in", "NA", ""]).transform(
    (value) => (value === "" ? null : value),
  ),
  houseStreetVillage: optionalText,
  barangay: optionalText,
  municipalityCity: optionalText,
  province: optionalText,
  tin: optionalText,
  height: optionalText,
  gsisSssId: optionalText,
  pagIbigNumber: optionalText,
  philHealthNumber: optionalText,
  email: optionalText,
  landline: optionalText,
  cellphone: optionalText,
  disabilities: z.array(z.enum(["Visual", "Hearing", "Speech", "Physical", "Others"])),
  disabilityOther: optionalText,
  employmentStatus: z.enum(["Employed", "Unemployed", "NA", ""]).transform(
    (value) => (value === "" ? null : value),
  ),
  employmentType: z.enum([
    "Wage",
    "Self-employed",
    "New entrant/fresh graduate",
    "Finished contract",
    "Resigned",
    "Retired",
    "Terminated/laid off local",
    "Terminated/laid off abroad",
    "Others",
    "NA",
    "",
  ]).transform((value) => (value === "" ? null : value)),
  employmentCountry: optionalText,
  employmentOther: optionalText,
  activelyLookingForWork: optionalBoolean,
  lookingForWorkDuration: optionalText,
  willingToWorkImmediately: optionalBoolean,
  availableWhen: optionalText,
  fourPsBeneficiary: optionalBoolean,
  fourPsHouseholdId: optionalText,
  preferredOccupations: blankableList(4),
  preferredLocalLocations: blankableList(3),
  preferredOverseasCountries: blankableList(3),
  expectedSalaryRange: optionalText,
  passportNumber: optionalText,
  passportExpiry: optionalDate,
  languageProficiency: z.strictObject({
    english: languageSkill,
    filipino: languageSkill,
    other: languageSkill.extend({ name: optionalText }),
  }),
  educationalBackground: z.array(education).length(4),
  technicalTraining: z.array(training).max(3),
  civilServiceEligibilities: z.array(civilServiceEligibility).max(2),
  professionalLicenses: z.array(professionalLicense).max(2),
  workExperiences: workExperienceList,
  otherSkills: z.strictObject({
    selected: z.array(z.enum(skills)),
    other: optionalText,
  }),
  applicantConsent: optionalBoolean,
  applicantConsentDate: optionalDate,
  pesoEligiblePrograms: z.array(z.enum(eligiblePrograms)),
  pesoOtherPrograms: optionalText,
  assessedBy: optionalText,
  assessmentDate: optionalDate,
});

export const createCdspSchoolSchema = z.strictObject({
  name: z.string().trim().min(1).max(240),
});

export const cdspSchoolIdSchema = z.uuid();

export const listCdspParticipantsSchema = z.strictObject({
  schoolId: z.uuid(),
  search: z.string().trim().max(120).default(""),
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(20), z.literal(50)]).default(50),
});

export const createCdspParticipantSchema = z.strictObject({
  schoolId: z.uuid(),
  submissionId: z.uuid(),
  values: cdspParticipantValuesSchema,
});

export const updateCdspParticipantSchema = z.strictObject({
  id: z.uuid(),
  schoolId: z.uuid(),
  expectedVersion: z.number().int().min(1).max(2147483646),
  values: cdspParticipantValuesSchema,
});

export const cdspParticipantActionSchema = z.strictObject({
  id: z.uuid(),
  schoolId: z.uuid(),
  expectedVersion: z.number().int().min(1).max(2147483646),
});

export const cdspParticipantLookupSchema = z.strictObject({
  id: z.uuid(),
  schoolId: z.uuid(),
});

export function cdspParticipantValues(input: unknown) {
  const parsed = cdspParticipantValuesSchema.safeParse(input);
  if (!parsed.success) throw new Error("CDSP_PARTICIPANT_VALIDATION");
  return parsed.data;
}

export type CdspParticipantFormValues = {
  surname: string;
  firstName: string;
  middleName: string;
  suffix: string;
  dateOfBirth: string;
  placeOfBirth: string;
  sex: string;
  religion: string;
  civilStatus: string;
  houseStreetVillage: string;
  barangay: string;
  municipalityCity: string;
  province: string;
  tin: string;
  height: string;
  gsisSssId: string;
  pagIbigNumber: string;
  philHealthNumber: string;
  email: string;
  landline: string;
  cellphone: string;
  disabilities: string[];
  disabilityOther: string;
  employmentStatus: string;
  employmentType: string;
  employmentCountry: string;
  employmentOther: string;
  activelyLookingForWork: boolean | null;
  lookingForWorkDuration: string;
  willingToWorkImmediately: boolean | null;
  availableWhen: string;
  fourPsBeneficiary: boolean | null;
  fourPsHouseholdId: string;
  preferredOccupations: string[];
  preferredLocalLocations: string[];
  preferredOverseasCountries: string[];
  expectedSalaryRange: string;
  passportNumber: string;
  passportExpiry: string;
  languageProficiency: {
    english: z.infer<typeof languageSkill>;
    filipino: z.infer<typeof languageSkill>;
    other: z.infer<typeof languageSkill> & { name: string };
  };
  educationalBackground: {
    level: "Elementary" | "Secondary" | "Tertiary" | "Graduate studies";
    school: string;
    course: string;
    yearGraduated: string;
    levelIfUndergraduate: string;
    yearLastAttended: string;
    awardsReceived: string;
  }[];
  technicalTraining: {
    course: string;
    durationFrom: string;
    durationTo: string;
    institution: string;
    certificatesReceived: string;
  }[];
  civilServiceEligibilities: { name: string; rating: string; examDate: string }[];
  professionalLicenses: { name: string; validUntil: string }[];
  workExperiences: {
    company: string;
    address: string;
    position: string;
    dateFrom: string;
    dateTo: string;
    status: string;
  }[];
  otherSkills: { selected: string[]; other: string };
  applicantConsent: boolean | null;
  applicantConsentDate: string;
  pesoEligiblePrograms: string[];
  pesoOtherPrograms: string;
  assessedBy: string;
  assessmentDate: string;
};

const emptyLanguageSkill = { read: false, write: false, speak: false, understand: false };

export function emptyCdspParticipantFormValues(): CdspParticipantFormValues {
  return {
    surname: "",
    firstName: "",
    middleName: "",
    suffix: "",
    dateOfBirth: "",
    placeOfBirth: "",
    sex: "",
    religion: "",
    civilStatus: "",
    houseStreetVillage: "",
    barangay: "",
    municipalityCity: "",
    province: "",
    tin: "",
    height: "",
    gsisSssId: "",
    pagIbigNumber: "",
    philHealthNumber: "",
    email: "",
    landline: "",
    cellphone: "",
    disabilities: [],
    disabilityOther: "",
    employmentStatus: "",
    employmentType: "",
    employmentCountry: "",
    employmentOther: "",
    activelyLookingForWork: null,
    lookingForWorkDuration: "",
    willingToWorkImmediately: null,
    availableWhen: "",
    fourPsBeneficiary: null,
    fourPsHouseholdId: "",
    preferredOccupations: [],
    preferredLocalLocations: [],
    preferredOverseasCountries: [],
    expectedSalaryRange: "",
    passportNumber: "",
    passportExpiry: "",
    languageProficiency: {
      english: { ...emptyLanguageSkill },
      filipino: { ...emptyLanguageSkill },
      other: { ...emptyLanguageSkill, name: "" },
    },
    educationalBackground: ["Elementary", "Secondary", "Tertiary", "Graduate studies"].map(
      (level) => ({
        level: level as CdspParticipantFormValues["educationalBackground"][number]["level"],
        school: "",
        course: "",
        yearGraduated: "",
        levelIfUndergraduate: "",
        yearLastAttended: "",
        awardsReceived: "",
      }),
    ),
    technicalTraining: [],
    civilServiceEligibilities: [],
    professionalLicenses: [],
    workExperiences: [],
    otherSkills: { selected: [], other: "" },
    applicantConsent: null,
    applicantConsentDate: "",
    pesoEligiblePrograms: [],
    pesoOtherPrograms: "",
    assessedBy: "",
    assessmentDate: "",
  };
}

export type CdspParticipantRecord = typeof cdspParticipants.$inferSelect;

export function cdspParticipantToFormValues(
  participant: CdspParticipantRecord,
): CdspParticipantFormValues {
  const text = (value: string | null) => value ?? "";
  const languages = participant.languageProficiency;
  const emptyEducation = emptyCdspParticipantFormValues().educationalBackground;
  const educationByLevel = new Map(
    participant.educationalBackground.map((entry) => [entry.level, entry]),
  );
  return {
    surname: participant.surname,
    firstName: participant.firstName,
    middleName: text(participant.middleName),
    suffix: text(participant.suffix),
    dateOfBirth: participant.dateOfBirth,
    placeOfBirth: text(participant.placeOfBirth),
    sex: participant.sex,
    religion: text(participant.religion),
    civilStatus: text(participant.civilStatus),
    houseStreetVillage: text(participant.houseStreetVillage),
    barangay: text(participant.barangay),
    municipalityCity: text(participant.municipalityCity),
    province: text(participant.province),
    tin: text(participant.tin),
    height: text(participant.height),
    gsisSssId: text(participant.gsisSssId),
    pagIbigNumber: text(participant.pagIbigNumber),
    philHealthNumber: text(participant.philHealthNumber),
    email: text(participant.email),
    landline: text(participant.landline),
    cellphone: text(participant.cellphone),
    disabilities: participant.disabilities,
    disabilityOther: text(participant.disabilityOther),
    employmentStatus: text(participant.employmentStatus),
    employmentType: text(participant.employmentType),
    employmentCountry: text(participant.employmentCountry),
    employmentOther: text(participant.employmentOther),
    activelyLookingForWork: participant.activelyLookingForWork,
    lookingForWorkDuration: text(participant.lookingForWorkDuration),
    willingToWorkImmediately: participant.willingToWorkImmediately,
    availableWhen: text(participant.availableWhen),
    fourPsBeneficiary: participant.fourPsBeneficiary,
    fourPsHouseholdId: text(participant.fourPsHouseholdId),
    preferredOccupations: participant.preferredOccupations,
    preferredLocalLocations: participant.preferredLocalLocations,
    preferredOverseasCountries: participant.preferredOverseasCountries,
    expectedSalaryRange: text(participant.expectedSalaryRange),
    passportNumber: text(participant.passportNumber),
    passportExpiry: text(participant.passportExpiry),
    languageProficiency: {
      english: languages.english,
      filipino: languages.filipino,
      other: { ...languages.other, name: text(languages.other.name) },
    },
    educationalBackground: emptyEducation.map((empty) => {
      const entry = educationByLevel.get(empty.level);
      return {
        level: empty.level,
        school: text(entry?.school ?? null),
        course: text(entry?.course ?? null),
        yearGraduated: text(entry?.yearGraduated ?? null),
        levelIfUndergraduate: text(entry?.levelIfUndergraduate ?? null),
        yearLastAttended: text(entry?.yearLastAttended ?? null),
        awardsReceived: text(entry?.awardsReceived ?? null),
      };
    }),
    technicalTraining: participant.technicalTraining.map((entry) => ({
      course: text(entry.course),
      durationFrom: text(entry.durationFrom),
      durationTo: text(entry.durationTo),
      institution: text(entry.institution),
      certificatesReceived: text(entry.certificatesReceived),
    })),
    civilServiceEligibilities: participant.civilServiceEligibilities.map((entry) => ({
      name: text(entry.name),
      rating: text(entry.rating),
      examDate: text(entry.examDate),
    })),
    professionalLicenses: participant.professionalLicenses.map((entry) => ({
      name: text(entry.name),
      validUntil: text(entry.validUntil),
    })),
    workExperiences: participant.workExperiences.map((entry) => ({
      company: text(entry.company),
      address: text(entry.address),
      position: text(entry.position),
      dateFrom: text(entry.dateFrom),
      dateTo: text(entry.dateTo),
      status: text(entry.status),
    })),
    otherSkills: {
      selected: participant.otherSkills.selected,
      other: text(participant.otherSkills.other),
    },
    applicantConsent: participant.applicantConsent,
    applicantConsentDate: text(participant.applicantConsentDate),
    pesoEligiblePrograms: participant.pesoEligiblePrograms,
    pesoOtherPrograms: text(participant.pesoOtherPrograms),
    assessedBy: text(participant.assessedBy),
    assessmentDate: text(participant.assessmentDate),
  };
}

export function booleanFromYesNo(value: string): boolean | null {
  return value === "yes" ? true : value === "no" ? false : null;
}

export function yesNoFromBoolean(value: boolean | null): z.infer<typeof yesNo> {
  return value === true ? "yes" : value === false ? "no" : "";
}

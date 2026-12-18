"use client";

import { useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { booleanFromYesNo, emptyCdspParticipantFormValues, type CdspParticipantFormValues } from "./persistence/participant-validation";
import {
  createCdspParticipant,
  editCdspParticipant,
} from "./persistence/actions";
import Link from "next/link";

type Props = {
  schoolId: string;
  schoolName: string;
  initialValues?: CdspParticipantFormValues;
  record?: { id: string; version: number };
};

type EducationRow = CdspParticipantFormValues["educationalBackground"][number];
type TrainingRow = CdspParticipantFormValues["technicalTraining"][number];
type EligibilityRow = CdspParticipantFormValues["civilServiceEligibilities"][number];
type LicenseRow = CdspParticipantFormValues["professionalLicenses"][number];
type WorkRow = CdspParticipantFormValues["workExperiences"][number];

const skillOptions = [
  "auto mechanic", "beautician", "carpentry work", "computer literate",
  "domestic chores", "driver", "electrician", "embroidery", "gardening",
  "masonry", "painter/artist", "painting jobs", "photography", "plumbing",
  "sewing dresses", "stenography", "tailoring",
];
const disabilityOptions = ["Visual", "Hearing", "Speech", "Physical", "Others"];
const skillNames = ["read", "write", "speak", "understand"] as const;

function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`grid content-start gap-1.5 text-sm font-medium ${className}`}>
      {label}
      {children}
    </label>
  );
}

function TextField({
  label,
  value,
  onChange,
  required = false,
  type = "text",
  placeholder = "Optional — enter NA if not applicable",
  maxLength = 1000,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
  placeholder?: string;
  maxLength?: number;
}) {
  return (
    <Field label={label}>
      <Input
        type={type}
        value={value}
        required={required}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </Field>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <select
        className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        <option value="">Not provided</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </Field>
  );
}

function OptionalYesNo({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean | null;
  onChange: (value: boolean | null) => void;
}) {
  const choice = value === true ? "yes" : value === false ? "no" : "";
  return (
    <Field label={label}>
      <select
        className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
        value={choice}
        onChange={(event) => onChange(booleanFromYesNo(event.currentTarget.value))}
      >
        <option value="">Not provided</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    </Field>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <legend className="px-1 text-base font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

function StringList({
  label,
  values,
  maximum,
  onChange,
}: {
  label: string;
  values: string[];
  maximum: number;
  onChange: (values: string[]) => void;
}) {
  return (
    <fieldset className="grid gap-3">
      <legend className="text-sm font-medium">{label} (up to {maximum})</legend>
      {values.map((value, index) => (
        <div key={index} className="flex items-center gap-2">
          <Input
            value={value}
            maxLength={1000}
            placeholder="Optional — enter NA if not applicable"
            aria-label={`${label} ${index + 1}`}
            onChange={(event) => onChange(values.map((item, i) => i === index ? event.currentTarget.value : item))}
          />
          <Button
            type="button"
            variant="outline"
            aria-label={`Remove ${label} ${index + 1}`}
            onClick={() => onChange(values.filter((_, i) => i !== index))}
          >
            Remove
          </Button>
        </div>
      ))}
      {values.length < maximum && (
        <Button type="button" variant="outline" className="w-fit" onClick={() => onChange([...values, ""])}>
          Add {label.toLowerCase()}
        </Button>
      )}
    </fieldset>
  );
}

function CheckList({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: readonly string[];
  selected: string[];
  onChange: (selected: string[]) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {options.map((option) => (
          <label key={option} className="flex min-h-9 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(option)}
              onChange={(event) => onChange(
                event.currentTarget.checked
                  ? [...selected, option]
                  : selected.filter((item) => item !== option),
              )}
            />
            {option}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CdspParticipantForm({
  schoolId,
  schoolName,
  initialValues,
  record,
}: Props) {
  const router = useRouter();
  const [values, setValues] = useState(initialValues ?? emptyCdspParticipantFormValues);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [submissionId] = useState(() => crypto.randomUUID());
  const editing = Boolean(record);

  function update<K extends keyof CdspParticipantFormValues>(
    key: K,
    value: CdspParticipantFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function updateEducation(index: number, key: keyof EducationRow, value: string) {
    update("educationalBackground", values.educationalBackground.map((row, i) =>
      i === index ? { ...row, [key]: value } : row,
    ));
  }

  function updateTraining(index: number, key: keyof TrainingRow, value: string) {
    update("technicalTraining", values.technicalTraining.map((row, i) =>
      i === index ? { ...row, [key]: value } : row,
    ));
  }

  function updateEligibility(index: number, key: keyof EligibilityRow, value: string) {
    update("civilServiceEligibilities", values.civilServiceEligibilities.map((row, i) =>
      i === index ? { ...row, [key]: value } : row,
    ));
  }

  function updateLicense(index: number, key: keyof LicenseRow, value: string) {
    update("professionalLicenses", values.professionalLicenses.map((row, i) =>
      i === index ? { ...row, [key]: value } : row,
    ));
  }

  function updateWork(index: number, key: keyof WorkRow, value: string) {
    update("workExperiences", values.workExperiences.map((row, i) =>
      i === index ? { ...row, [key]: value } : row,
    ));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    startTransition(async () => {
      const result = record
        ? await editCdspParticipant({
            id: record.id,
            schoolId,
            expectedVersion: record.version,
            values,
          })
        : await createCdspParticipant({ schoolId, submissionId, values });
      if (!result.ok) {
        setError(
          result.error === "validation"
            ? "Check the required fields, date formats and maximum number of entries."
            : result.error === "conflict"
              ? "This record changed before it could be saved. Reload the page and try again."
              : "The participant could not be saved. Check your access and database connection.",
        );
        return;
      }
      router.push(`/cdsp/${schoolId}`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={editing ? "Edit participant" : "Add participant"}
        description={schoolName}
        actions={
          <Link href={`/cdsp/${schoolId}`} className={buttonVariants({ variant: "outline" })}>
            Back to participants
          </Link>
        }
      />
      <p className="text-sm text-muted-foreground">
        Required: surname, first name, date of birth and sex. Other fields are optional; enter NA where applicable.
      </p>
      <form onSubmit={submit} className="space-y-5">
        <Section title="I. Personal Information">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <TextField label="Surname" value={values.surname} required onChange={(value) => update("surname", value)} />
            <TextField label="First name" value={values.firstName} required onChange={(value) => update("firstName", value)} />
            <TextField label="Middle name" value={values.middleName} onChange={(value) => update("middleName", value)} />
            <TextField label="Suffix" value={values.suffix} onChange={(value) => update("suffix", value)} />
            <TextField label="Date of birth" type="date" value={values.dateOfBirth} required placeholder="" onChange={(value) => update("dateOfBirth", value)} />
            <TextField label="Place of birth" value={values.placeOfBirth} onChange={(value) => update("placeOfBirth", value)} />
            <TextField label="Sex" value={values.sex} required onChange={(value) => update("sex", value)} />
            <TextField label="Religion" value={values.religion} onChange={(value) => update("religion", value)} />
            <SelectField label="Civil status" value={values.civilStatus} options={["Single", "Married", "Widowed", "Separated", "Live-in", "NA"]} onChange={(value) => update("civilStatus", value)} />
          </div>
          <h3 className="font-medium">Present address</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <TextField label="House no./street/village" value={values.houseStreetVillage} onChange={(value) => update("houseStreetVillage", value)} />
            <TextField label="Barangay" value={values.barangay} onChange={(value) => update("barangay", value)} />
            <TextField label="Municipality/city" value={values.municipalityCity} onChange={(value) => update("municipalityCity", value)} />
            <TextField label="Province" value={values.province} onChange={(value) => update("province", value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <TextField label="TIN" value={values.tin} onChange={(value) => update("tin", value)} />
            <TextField label="Height" value={values.height} onChange={(value) => update("height", value)} />
            <TextField label="GSIS/SSS ID no." value={values.gsisSssId} onChange={(value) => update("gsisSssId", value)} />
            <TextField label="Pag-IBIG no." value={values.pagIbigNumber} onChange={(value) => update("pagIbigNumber", value)} />
            <TextField label="PhilHealth no." value={values.philHealthNumber} onChange={(value) => update("philHealthNumber", value)} />
            <TextField label="Email" value={values.email} onChange={(value) => update("email", value)} />
            <TextField label="Landline" value={values.landline} onChange={(value) => update("landline", value)} />
            <TextField label="Cellphone" value={values.cellphone} onChange={(value) => update("cellphone", value)} />
          </div>
          <CheckList
            label="Disability"
            options={disabilityOptions}
            selected={values.disabilities}
            onChange={(disabilities) => update("disabilities", disabilities)}
          />
          {values.disabilities.includes("Others") && (
            <TextField label="Other disability (specify)" value={values.disabilityOther} onChange={(value) => update("disabilityOther", value)} />
          )}
          <h3 className="font-medium">Employment status and availability</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SelectField label="Employment status" value={values.employmentStatus} options={["Employed", "Unemployed", "NA"]} onChange={(value) => update("employmentStatus", value)} />
            <SelectField
              label="Employment type"
              value={values.employmentType}
              options={["Wage", "Self-employed", "New entrant/fresh graduate", "Finished contract", "Resigned", "Retired", "Terminated/laid off local", "Terminated/laid off abroad", "Others", "NA"]}
              onChange={(value) => update("employmentType", value)}
            />
            {values.employmentType === "Terminated/laid off abroad" && (
              <TextField label="Country" value={values.employmentCountry} onChange={(value) => update("employmentCountry", value)} />
            )}
            {values.employmentType === "Others" && (
              <TextField label="Other employment type (specify)" value={values.employmentOther} onChange={(value) => update("employmentOther", value)} />
            )}
            <OptionalYesNo label="Actively looking for work" value={values.activelyLookingForWork} onChange={(value) => update("activelyLookingForWork", value)} />
            <TextField label="If yes, how long?" value={values.lookingForWorkDuration} onChange={(value) => update("lookingForWorkDuration", value)} />
            <OptionalYesNo label="Willing to work immediately" value={values.willingToWorkImmediately} onChange={(value) => update("willingToWorkImmediately", value)} />
            <TextField label="If no, when?" value={values.availableWhen} onChange={(value) => update("availableWhen", value)} />
            <OptionalYesNo label="4Ps beneficiary" value={values.fourPsBeneficiary} onChange={(value) => update("fourPsBeneficiary", value)} />
            <TextField label="4Ps household ID no." value={values.fourPsHouseholdId} onChange={(value) => update("fourPsHouseholdId", value)} />
          </div>
        </Section>

        <Section title="II. Job Preference">
          <StringList label="Preferred occupation" values={values.preferredOccupations} maximum={4} onChange={(value) => update("preferredOccupations", value)} />
          <StringList label="Preferred local city/municipality" values={values.preferredLocalLocations} maximum={3} onChange={(value) => update("preferredLocalLocations", value)} />
          <StringList label="Preferred overseas country" values={values.preferredOverseasCountries} maximum={3} onChange={(value) => update("preferredOverseasCountries", value)} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField label="Expected salary range" value={values.expectedSalaryRange} onChange={(value) => update("expectedSalaryRange", value)} />
            <TextField label="Passport no." value={values.passportNumber} onChange={(value) => update("passportNumber", value)} />
            <TextField label="Passport expiry date" value={values.passportExpiry} placeholder="YYYY-MM-DD or NA" onChange={(value) => update("passportExpiry", value)} />
          </div>
        </Section>

        <Section title="III. Language/Dialect Proficiency">
          <p className="text-sm text-muted-foreground">Select each skill that applies.</p>
          {(["english", "filipino", "other"] as const).map((language) => (
            <fieldset key={language} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[12rem_1fr]">
              <legend className="px-1 font-medium">
                {language === "english" ? "English" : language === "filipino" ? "Filipino" : "Others"}
              </legend>
              {language === "other" && (
                <TextField
                  label="Other language/dialect"
                  value={values.languageProficiency.other.name}
                  onChange={(name) => update("languageProficiency", {
                    ...values.languageProficiency,
                    other: { ...values.languageProficiency.other, name },
                  })}
                />
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {skillNames.map((skill) => (
                  <label key={skill} className="flex min-h-9 items-center gap-2 text-sm capitalize">
                    <input
                      type="checkbox"
                      checked={values.languageProficiency[language][skill]}
                      onChange={(event) => update("languageProficiency", {
                        ...values.languageProficiency,
                        [language]: {
                          ...values.languageProficiency[language],
                          [skill]: event.currentTarget.checked,
                        },
                      })}
                    />
                    {skill}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </Section>

        <Section title="IV. Educational Background">
          {values.educationalBackground.map((row, index) => (
            <fieldset key={row.level} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-3">
              <legend className="px-1 font-medium">{row.level}</legend>
              <TextField label="School" value={row.school} onChange={(value) => updateEducation(index, "school", value)} />
              <TextField label="Course" value={row.course} onChange={(value) => updateEducation(index, "course", value)} />
              <TextField label="Year graduated" value={row.yearGraduated} onChange={(value) => updateEducation(index, "yearGraduated", value)} />
              <TextField label="Level (if undergraduate)" value={row.levelIfUndergraduate} onChange={(value) => updateEducation(index, "levelIfUndergraduate", value)} />
              <TextField label="Year last attended" value={row.yearLastAttended} onChange={(value) => updateEducation(index, "yearLastAttended", value)} />
              <TextField label="Awards received" value={row.awardsReceived} onChange={(value) => updateEducation(index, "awardsReceived", value)} />
            </fieldset>
          ))}
        </Section>

        <Section title="V. Technical/Vocational Training">
          <p className="text-sm text-muted-foreground">Add up to three training records.</p>
          {values.technicalTraining.map((row, index) => (
            <fieldset key={index} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-3">
              <legend className="px-1 font-medium">Training {index + 1}</legend>
              <TextField label="Course" value={row.course} onChange={(value) => updateTraining(index, "course", value)} />
              <TextField label="Duration from" value={row.durationFrom} placeholder="YYYY-MM or NA" onChange={(value) => updateTraining(index, "durationFrom", value)} />
              <TextField label="Duration to" value={row.durationTo} placeholder="YYYY-MM or NA" onChange={(value) => updateTraining(index, "durationTo", value)} />
              <TextField label="Training institution" value={row.institution} onChange={(value) => updateTraining(index, "institution", value)} />
              <TextField label="Certificates received (e.g. NC I–IV)" value={row.certificatesReceived} onChange={(value) => updateTraining(index, "certificatesReceived", value)} />
              <Button type="button" variant="outline" className="w-fit self-end" onClick={() => update("technicalTraining", values.technicalTraining.filter((_, i) => i !== index))}>Remove training</Button>
            </fieldset>
          ))}
          {values.technicalTraining.length < 3 && (
            <Button type="button" variant="outline" onClick={() => update("technicalTraining", [...values.technicalTraining, { course: "", durationFrom: "", durationTo: "", institution: "", certificatesReceived: "" }])}>Add training</Button>
          )}
        </Section>

        <Section title="VI. Eligibility/Professional License">
          <h3 className="font-medium">Civil service eligibility (up to two)</h3>
          {values.civilServiceEligibilities.map((row, index) => (
            <fieldset key={index} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3">
              <legend className="px-1 font-medium">Eligibility {index + 1}</legend>
              <TextField label="Name" value={row.name} onChange={(value) => updateEligibility(index, "name", value)} />
              <TextField label="Rating" value={row.rating} onChange={(value) => updateEligibility(index, "rating", value)} />
              <TextField label="Date of exam" value={row.examDate} placeholder="YYYY-MM-DD or NA" onChange={(value) => updateEligibility(index, "examDate", value)} />
              <Button type="button" variant="outline" className="w-fit" onClick={() => update("civilServiceEligibilities", values.civilServiceEligibilities.filter((_, i) => i !== index))}>Remove eligibility</Button>
            </fieldset>
          ))}
          {values.civilServiceEligibilities.length < 2 && (
            <Button type="button" variant="outline" onClick={() => update("civilServiceEligibilities", [...values.civilServiceEligibilities, { name: "", rating: "", examDate: "" }])}>Add eligibility</Button>
          )}
          <h3 className="font-medium">PRC license (up to two)</h3>
          {values.professionalLicenses.map((row, index) => (
            <fieldset key={index} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
              <legend className="px-1 font-medium">License {index + 1}</legend>
              <TextField label="Name" value={row.name} onChange={(value) => updateLicense(index, "name", value)} />
              <TextField label="Valid until" value={row.validUntil} placeholder="YYYY-MM-DD or NA" onChange={(value) => updateLicense(index, "validUntil", value)} />
              <Button type="button" variant="outline" className="w-fit" onClick={() => update("professionalLicenses", values.professionalLicenses.filter((_, i) => i !== index))}>Remove license</Button>
            </fieldset>
          ))}
          {values.professionalLicenses.length < 2 && (
            <Button type="button" variant="outline" onClick={() => update("professionalLicenses", [...values.professionalLicenses, { name: "", validUntil: "" }])}>Add PRC license</Button>
          )}
        </Section>

        <Section title="VII. Work Experience (last 10 years, most recent first)">
          {values.workExperiences.map((row, index) => (
            <fieldset key={index} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-3">
              <legend className="px-1 font-medium">Work experience {index + 1}</legend>
              <TextField label="Company" value={row.company} onChange={(value) => updateWork(index, "company", value)} />
              <TextField label="Address (city/municipality)" value={row.address} onChange={(value) => updateWork(index, "address", value)} />
              <TextField label="Position" value={row.position} onChange={(value) => updateWork(index, "position", value)} />
              <TextField label="Inclusive date from" value={row.dateFrom} placeholder="MM/YYYY or NA" onChange={(value) => updateWork(index, "dateFrom", value)} />
              <TextField label="Inclusive date to" value={row.dateTo} placeholder="MM/YYYY or NA" onChange={(value) => updateWork(index, "dateTo", value)} />
              <SelectField label="Status" value={row.status} options={["Permanent", "Contractual", "Part-time", "Probationary", "NA"]} onChange={(value) => updateWork(index, "status", value)} />
              <Button type="button" variant="outline" className="w-fit" onClick={() => update("workExperiences", values.workExperiences.filter((_, i) => i !== index))}>Remove work experience</Button>
            </fieldset>
          ))}
          <Button type="button" variant="outline" onClick={() => update("workExperiences", [...values.workExperiences, { company: "", address: "", position: "", dateFrom: "", dateTo: "", status: "" }])}>Add work experience</Button>
        </Section>

        <Section title="VIII. Other Skills Without Formal Training">
          <CheckList
            label="Select applicable skills"
            options={skillOptions}
            selected={values.otherSkills.selected}
            onChange={(selected) => update("otherSkills", { ...values.otherSkills, selected })}
          />
          <TextField label="Other skills (specify)" value={values.otherSkills.other} onChange={(other) => update("otherSkills", { ...values.otherSkills, other })} />
        </Section>

        <Section title="Certification and PESO use only">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={values.applicantConsent === true}
                onChange={(event) => update("applicantConsent", event.currentTarget.checked)}
              />
              Applicant consent
            </label>
            <TextField label="Consent date" value={values.applicantConsentDate} placeholder="YYYY-MM-DD or NA" onChange={(value) => update("applicantConsentDate", value)} />
          </div>
          <CheckList
            label="Eligible for program"
            options={["SPES", "GIP", "TUPAD", "JobStart"]}
            selected={values.pesoEligiblePrograms}
            onChange={(selected) => update("pesoEligiblePrograms", selected)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Other program (specify)" value={values.pesoOtherPrograms} onChange={(value) => update("pesoOtherPrograms", value)} />
            <TextField label="Assessed by" value={values.assessedBy} onChange={(value) => update("assessedBy", value)} />
            <TextField label="Assessment date" value={values.assessmentDate} placeholder="YYYY-MM-DD or NA" onChange={(value) => update("assessmentDate", value)} />
          </div>
        </Section>

        {error && <p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : editing ? "Save changes" : "Save participant"}
          </Button>
          <Link href={`/cdsp/${schoolId}`} className={buttonVariants({ variant: "outline" })}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}

import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import type { CdspCapabilities } from "./capabilities";
import type { CdspSchoolSummary } from "./persistence/participant-repository";
import {
  cdspParticipantToFormValues,
  type CdspParticipantRecord,
  type CdspParticipantFormValues,
} from "./persistence/participant-validation";

const sections: readonly {
  title: string;
  keys: readonly (keyof CdspParticipantFormValues)[];
}[] = [
  {
    title: "I. Personal Information",
    keys: [
      "surname", "firstName", "middleName", "suffix", "dateOfBirth", "placeOfBirth",
      "sex", "religion", "civilStatus", "houseStreetVillage", "barangay",
      "municipalityCity", "province", "tin", "height", "gsisSssId", "pagIbigNumber",
      "philHealthNumber", "email", "landline", "cellphone", "disabilities",
      "disabilityOther", "employmentStatus", "employmentType", "employmentCountry",
      "employmentOther", "activelyLookingForWork", "lookingForWorkDuration",
      "willingToWorkImmediately", "availableWhen", "fourPsBeneficiary", "fourPsHouseholdId",
    ],
  },
  {
    title: "II. Job Preference",
    keys: [
      "preferredOccupations", "preferredLocalLocations", "preferredOverseasCountries",
      "expectedSalaryRange", "passportNumber", "passportExpiry",
    ],
  },
  { title: "III. Language/Dialect Proficiency", keys: ["languageProficiency"] },
  { title: "IV. Educational Background", keys: ["educationalBackground"] },
  { title: "V. Technical/Vocational Training", keys: ["technicalTraining"] },
  {
    title: "VI. Eligibility/Professional License",
    keys: ["civilServiceEligibilities", "professionalLicenses"],
  },
  { title: "VII. Work Experience", keys: ["workExperiences"] },
  { title: "VIII. Other Skills Without Formal Training", keys: ["otherSkills"] },
  {
    title: "Certification and PESO use only",
    keys: [
      "applicantConsent", "applicantConsentDate", "pesoEligiblePrograms",
      "pesoOtherPrograms", "assessedBy", "assessmentDate",
    ],
  },
];

function labelFor(key: string) {
  return key.replace(/([A-Z])/g, " $1").replace(/^./, (value) => value.toUpperCase());
}

function display(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not provided";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    if (!value.length) return "Not provided";
    return value.map((item) => typeof item === "object" && item !== null
      ? Object.entries(item)
        .filter(([, field]) => field !== null && field !== "")
        .map(([key, field]) => `${labelFor(key)}: ${display(field)}`)
        .join(", ")
      : String(item)).join("; ");
  }
  if (typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, field]) => field !== null && field !== false && field !== "");
    return entries.length
      ? entries.map(([key, field]) => `${labelFor(key)}: ${display(field)}`).join("; ")
      : "Not provided";
  }
  return String(value);
}

export function CdspParticipantDetail({
  school,
  participant,
  capabilities,
}: {
  school: CdspSchoolSummary;
  participant: CdspParticipantRecord;
  capabilities: CdspCapabilities;
}) {
  const values = cdspParticipantToFormValues(participant);
  const name = [values.firstName, values.middleName, values.surname, values.suffix]
    .filter(Boolean)
    .join(" ");
  const editHref = `/cdsp/${school.id}/participants/${participant.id}/edit`;

  return (
    <div className="space-y-5">
      <PageHeader
        title={name}
        description={school.name}
        breadcrumbs={[
          { label: "CDSP Schools", href: "/cdsp" },
          { label: school.name, href: `/cdsp/${school.id}` },
          { label: "Participant" },
        ]}
        actions={
          capabilities.update ? (
            <Link href={editHref} className={buttonVariants()}>
              Edit participant
            </Link>
          ) : undefined
        }
      />
      {sections.map((section) => (
        <section key={section.title} className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
          <h2 className="font-semibold">{section.title}</h2>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {section.keys.map((key) => (
              <div key={key} className="min-w-0">
                <dt className="text-sm text-muted-foreground">{labelFor(key)}</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words text-sm">
                  {display(values[key])}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <Link href={`/cdsp/${school.id}`} className={buttonVariants({ variant: "outline" })}>
        Back to participants
      </Link>
    </div>
  );
}

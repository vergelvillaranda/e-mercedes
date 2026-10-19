import { z } from "zod";
import type { RecordFormField, RecordFormValues } from "@/components/records/record-form-dialog";
import { OFW_STATUSES, type OfwDemoRecord } from "./demo-records";

type OfwField = RecordFormField & {
  name: "applicantName" | "destinationCountry" | "recruitmentAgency" | "contact" | "status";
  required: boolean; maxLength: number;
  rule: "text" | "contact" | "status";
  source: "PDF §5.3 p5";
  businessApproval: "pending owner approval";
};

/** Configurable UI proposal ONLY. No official requiredness, country vocabulary,
 * phone/email convention, eligibility, licensing or transition policy inferred.
 */
const fields: readonly Omit<OfwField, "source" | "businessApproval">[] = [
  { name: "applicantName", label: "Applicant Name", section: "Applicant information", required: true, maxLength: 240, rule: "text" },
  { name: "destinationCountry", label: "Destination Country", section: "Applicant information", required: false, maxLength: 240, rule: "text" },
  { name: "recruitmentAgency", label: "Recruitment Agency", section: "Application information", required: false, maxLength: 240, rule: "text" },
  { name: "contact", label: "Contact", section: "Applicant information", required: false, maxLength: 80, rule: "contact" },
  { name: "status", label: "Status", section: "Application information", required: true, maxLength: 20, rule: "status", type: "select", options: OFW_STATUSES.map(value => ({ value, label: value })) },
];
export const OFW_VALIDATION_MATRIX: readonly OfwField[] = fields.map(item => ({ ...item, source: "PDF §5.3 p5", businessApproval: "pending owner approval",
  description: item.required ? "Provisionally required for this demo, not an approved office policy." : undefined,
}));

export function createOfwFormSchema(requiredOverrides: Partial<Record<OfwField["name"], boolean>> = {}) {
  return z.object(Object.fromEntries(OFW_VALIDATION_MATRIX.map(field => {
    let rule = z.string().trim().max(field.maxLength, `Use ${field.maxLength} characters or fewer.`)
      .refine(value => !/[\u0000-\u001f\u007f\u2028\u2029]/.test(value), "Use single-line text without control characters.");
    if (requiredOverrides[field.name] ?? field.required) rule = rule.min(1, `${field.label} is required for this demo.`);
    if (field.rule === "status") rule = rule.refine(value => OFW_STATUSES.includes(value as OfwDemoRecord["status"]), "Select one of the four defined OFW statuses.");
    // Contact is intentionally single-line TEXT, not a number. Preserve leading
    // zeros, + prefixes, extensions and email-like text. The PDF does not approve
    // a phone-only or country-specific format; no verification claim is made.
    return [field.name, rule];
  }))).strict();
}
export const OFW_FORM_SCHEMA = createOfwFormSchema();
export function ofwFormDefaults(record?: OfwDemoRecord): RecordFormValues {
  return Object.fromEntries(OFW_VALIDATION_MATRIX.map(field => [field.name,
    record ? record[field.name] ?? "" : field.name === "status" ? "Pre-departure" : "",
  ]));
}
export function ofwRecordFromForm(id: string, values: RecordFormValues): OfwDemoRecord {
  return { id, demonstration: true, applicantName: values.applicantName,
    destinationCountry: values.destinationCountry || null, recruitmentAgency: values.recruitmentAgency || null,
    contact: values.contact || null, status: values.status as OfwDemoRecord["status"] };
}

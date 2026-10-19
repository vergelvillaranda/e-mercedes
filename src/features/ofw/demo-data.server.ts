import "server-only";
import { OFW_STATUSES, type OfwDemoRecord } from "./demo-records";

/** Fictional data only; supplied after the OFW server route guard. */
export const OFW_DEMO_RECORDS: readonly OfwDemoRecord[] = Object.freeze(Array.from({ length: 24 }, (_, index) => Object.freeze({
  id: `demo-ofw-${index + 1}`,
  demonstration: true as const,
  applicantName: `Demonstration Applicant ${String(index + 1).padStart(2, "0")}`,
  destinationCountry: index === 0 ? null : `Fictional Destination Country ${["A", "B", "C"][index % 3]}`,
  recruitmentAgency: index === 0 ? null : `Fictional Agency ${index < 12 ? "A" : "B"}`,
  contact: index === 0 ? null : `DEMO-CONTACT-${String(index + 1).padStart(4, "0")}`,
  status: OFW_STATUSES[index % OFW_STATUSES.length],
})));

import "server-only";
import { TUPAD_STATUSES, type TupadDemoRecord } from "./demo-records";

/** Fictional fixtures only, supplied by the server AFTER its route guard.
 * No production records, actual source documents or dialable contact numbers.
 * All amounts/statuses are stored examples, never calculated or inferred.
 */
export const TUPAD_DEMO_RECORDS: readonly TupadDemoRecord[] = Array.from({ length: 24 }, (_, index) => ({
  id: `demo-tupad-${index + 1}`, tupadId: `DEMO-${String(index + 1).padStart(3, "0")}`,
  fullName: `Demonstration Beneficiary ${String(index + 1).padStart(2, "0")}`,
  firstName: "Demonstration", middleName: null, lastName: `Beneficiary ${String(index + 1).padStart(2, "0")}`, extensionName: null,
  barangay: `Demo Barangay ${["A", "B", "C"][index % 3]}`, municipality: "Mercedes (demo)",
  batchPeriod: `Demo Batch ${index < 12 ? "A" : "B"} / 2026`,
  status: TUPAD_STATUSES[index % TUPAD_STATUSES.length], demonstration: true,
  sex: index === 2 ? "Female (fictional)" : null,
  birthdate: index === 2 ? "1990-01-15" : null,
  contact: index === 2 ? "DEMO-CONTACT-003 (not dialable)" : null,
  street: index === 2 ? "Fictional Street 03" : null,
  province: "Camarines Norte (demo)",
  // A registry-only-style example has no invented payroll. One expressly
  // fictional payroll-style example exercises display, not wage computation.
  daysWorked: index === 2 ? 10 : null,
  dailyWage: index === 2 ? "570.00" : null,
  totalAmount: index === 2 ? "5700.00" : null,
  sourceFile: index === 2 ? "DEMO-ONLY-tupad-payroll.xlsx" : index === 0 ? "DEMO-ONLY-tupad-registry.xlsx" : null,
  sourceSheet: index === 2 ? "DEMO Payroll" : index === 0 ? "DEMO Registry" : null,
}));

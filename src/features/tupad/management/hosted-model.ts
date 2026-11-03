import type { createTupadReadRepository } from "./read-repository";
import type { ManagedRecord } from "./model";

type Repository = ReturnType<typeof createTupadReadRepository>;
type SummaryRow = Awaited<ReturnType<Repository["listAll"]>>[number];
type DetailRow = NonNullable<Awaited<ReturnType<Repository["get"]>>>;
export function managedRecordFromHostedRow(row: SummaryRow & Partial<DetailRow>): ManagedRecord {
  const text = (value: unknown) => value == null ? "" : String(value);
  return {
    id: row.id, personId: row.personId, category: row.category, year: row.year, batchId: row.batchId,
    batchLabel: row.batchLabel, officialBatchNumber: row.officialBatchNumber,
    values: {
      tupadId: text(row.tupadId), firstName: text(row.firstName), middleName: text(row.middleName), lastName: text(row.lastName), extensionName: text(row.extensionName),
      sex: text(row.sex), birthdate: text(row.birthdate), contact: text(row.contact), street: text(row.street), barangay: text(row.barangay), municipality: text(row.municipality), province: text(row.province),
      ...(row.dependent!==undefined?{dependent:row.dependent??""}:{}),batchPeriod: row.batchLabel, status: text(row.workflowStatus), daysWorked: text(row.daysWorked), dailyWage: text(row.dailyWage), totalAmount: text(row.totalAmount),
    },
    duplicateReview: false, workflowStatus: row.workflowStatus, paymentStatus: null, registrationState: null,
    participationKind: row.participationKind, version: row.version, duplicateWarning: row.validationDisposition === "warning",
    applicationDecision: row.applicationDecision, historyAvailable: row.historyAvailable, validationIssues: row.validationIssues,
    decisionHistory: row.decisionHistory?.map(event => ({ ...event, actor:event.actor??"Not disclosed", at: event.at.toISOString() })),
    sourceFile: row.sourceFile ?? undefined, sourceSheet: row.sourceSheet ?? undefined, sourceRow: row.sourceRow,
  };
}

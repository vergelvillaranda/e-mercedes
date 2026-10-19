/** Local preview model, deliberately separate from demo and persistence DTOs.
 * Participation classification never implies a payment/workflow status. */
export type ImportCategory = "Beneficiaries" | "Applicants";
export type ValidationState = "valid" | "warning" | "rejected";
export type ImportField = "year" | "firstName" | "middleName" | "lastName" | "extensionName" | "birthdate" | "street" | "barangay" | "municipality" | "province" | "dependent" | "tupadId" | "sex" | "contact" | "daysWorked" | "dailyWage" | "totalAmount";
export type ImportCell = { value: string; numeric?: boolean; formula?: boolean; invalid?: boolean; format?: string };
export type ImportSheet = { name: string; rows: { number: number; cells: Record<string, ImportCell> }[] };
export type ImportWorkbook = { sheets: ImportSheet[]; date1904: boolean };
export type ImportMapping = { column: string; sourceHeader: string; field: ImportField };
export type ImportBatch = {
  /** id identifies the worksheet slice; sourceBatchId groups both 2026 slices. */
  id: string; sourceBatchId: string; label: string; year: number; sourceFile: string; sourceSheet: string;
  officialBatchNumber: string | null; provenance: "Operator workbook" | "DOLE historical administrative group";
  category: ImportCategory; previewedAt: string; importedAt: null; recordCount: number;
  validation: ValidationState; mapping: ImportMapping[];
};
export type ImportedTupadRecord = {
  id: string; batchId: string; year: number; category: ImportCategory;
  participation: "Payroll worksheet" | "Didn't Work" | "Historical registry";
  workflowStatus: null; reasonNotWorking: null;
  sourceFile: string; sourceSheet: string; sourceRow: number;
  fields: Record<Exclude<ImportField, "year">, string | null>;
  validation: ValidationState; issues: string[]; duplicateCandidates: string[]; duplicateReferences: string[];
};
export type ImportPreview = {
  fingerprint: string; sourceFile: string; batches: ImportBatch[]; records: ImportedTupadRecord[];
  excluded: { sheet: string; row: number; reason: "Blank row" | "Header / template" | "Total / subtotal" }[];
  warnings: string[];
};
export const IMPORT_LIMITS = { fileBytes: 8 * 1024 * 1024, expandedBytes: 32 * 1024 * 1024,
  partBytes: 12 * 1024 * 1024, entries: 256, rows: 20000, cells: 300000, text: 2048 } as const;
export const APPROVED_WORKBOOKS = ["2026Record300_292.xlsx", "2026Record988_952.xlsx", "2024and2025_fromDOLE.xlsx"] as const;
export function mayPreviewImport(capabilities: { view: boolean; import?: boolean }) { return capabilities.view && capabilities.import === true; }
/** Content equality alone is not participation identity across named batches. */
export function previewSourceKey(sourceFile:string,fingerprint:string){return `${sourceFile}:${fingerprint}`;}

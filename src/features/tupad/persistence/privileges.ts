/** Proposed column capability matrix, NOT an executable live grant script.
 * Exact INSERT projection includes Drizzle's DEFAULT-filled columns. New columns
 * must fail closed until reviewed; do not replace with ALL/future-table grants.
 * SQL capabilities are not end-user authorization. Only the service binds actors.
 */
export const TUPAD_RUNTIME_COLUMNS = {
  select: ["id", "origin", "tupad_id", "full_name", "first_name", "middle_name", "last_name", "extension_name", "sex", "birthdate", "contact",
    "street", "barangay", "municipality", "province", "batch_period", "status", "days_worked", "daily_wage", "total_amount", "source_file", "source_sheet", "version", "created_at"],
  insert: ["id", "origin", "submission_id", "tupad_id", "full_name", "first_name", "middle_name", "last_name", "extension_name", "sex", "birthdate", "contact",
    "street", "barangay", "municipality", "province", "batch_period", "status", "days_worked", "daily_wage", "total_amount", "source_file", "source_sheet", "source_row",
    "source_artifact_sha256", "import_run_id", "version", "created_by", "updated_by", "created_at", "updated_at"],
  update: ["tupad_id", "full_name", "first_name", "middle_name", "last_name", "extension_name", "sex", "birthdate", "contact", "street", "barangay", "municipality",
    "province", "batch_period", "status", "days_worked", "daily_wage", "total_amount", "updated_by"],
} as const;

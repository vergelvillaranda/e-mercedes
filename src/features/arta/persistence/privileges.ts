/** Candidate capabilities, not a live grant script. Explicit DEFAULT-filled
 * INSERT projection matches installed Drizzle. No ownership/future-table grants.
 * SQL capabilities are not end-user authorization; service checks remain vital.
 */
export const ARTA_RUNTIME_COLUMNS = {
  select: ["id", "service_transaction", "target_processing_days", "reporting_month", "actual_days", "status", "version", "created_at"],
  insert: ["id", "submission_id", "service_transaction", "target_processing_days", "reporting_month", "actual_days", "status", "version", "created_by", "updated_by", "created_at", "updated_at"],
  update: ["service_transaction", "target_processing_days", "reporting_month", "actual_days", "status", "updated_by"],
} as const;

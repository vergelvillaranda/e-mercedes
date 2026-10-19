/** Candidate capabilities, not a live grant script. Explicit DEFAULT-filled
 * INSERT projection matches installed Drizzle. No ownership/future-table grants.
 * SQL capabilities are not end-user authorization; service checks remain vital.
 */
export const CDSP_RUNTIME_COLUMNS = {
  select: ["id", "beneficiary_group", "activity", "activity_date", "budget", "status", "version", "created_at"],
  insert: ["id", "submission_id", "beneficiary_group", "activity", "activity_date", "budget", "status", "version", "created_by", "updated_by", "created_at", "updated_at"],
  update: ["beneficiary_group", "activity", "activity_date", "budget", "status", "updated_by"],
} as const;

/** Candidate capabilities, not a live grant script. Explicit DEFAULT-filled
 * INSERT projection matches installed Drizzle. No ownership/future-table grants.
 * SQL capabilities are not end-user authorization; service checks remain vital.
 */
export const SPES_RUNTIME_COLUMNS = {
  select: ["id", "student_name", "school", "assigned_employer", "allowance", "application_status", "version", "created_at"],
  insert: ["id", "submission_id", "student_name", "school", "assigned_employer", "allowance", "application_status", "version", "created_by", "updated_by", "created_at", "updated_at"],
  update: ["student_name", "school", "assigned_employer", "allowance", "application_status", "updated_by"],
} as const;

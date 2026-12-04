/** Candidate capabilities. No table-wide DELETE, ownership or future-table grants.
 * SQL capabilities are not end-user authorization; service checks remain vital.
 */
export const CDSP_RUNTIME_COLUMNS = {
  select: ["id", "record_number", "activity_date", "school", "participants", "version", "deleted_at"],
  insert: ["submission_id", "record_number", "activity_date", "school", "participants", "created_by", "updated_by"],
  update: ["activity_date", "school", "participants", "updated_by", "deleted_at", "deleted_by"],
} as const;

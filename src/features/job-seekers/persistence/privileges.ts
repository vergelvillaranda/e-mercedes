/** Candidate capabilities, not a live grant script. Explicit DEFAULT-filled
 * INSERT projection matches installed Drizzle. No ownership/future-table grants.
 * SQL capabilities are not end-user authorization; service checks remain vital.
 */
export const JOB_SEEKERS_RUNTIME_COLUMNS = {
  select: ["id", "full_name", "skill_field", "date_registered", "contact", "status", "version", "created_at"],
  insert: ["id", "submission_id", "full_name", "skill_field", "date_registered", "contact", "status", "version", "created_by", "updated_by", "created_at", "updated_at"],
  update: ["full_name", "skill_field", "date_registered", "contact", "status", "updated_by"],
} as const;

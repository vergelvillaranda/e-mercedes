/** Candidate capabilities, not a live grant script. Explicit DEFAULT-filled
 * INSERT projection matches installed Drizzle. No ownership/future-table grants.
 * SQL capabilities are not end-user authorization; service checks remain vital.
 */
export const LIVELIHOOD_RUNTIME_COLUMNS = {
  select: ["id", "applicant_name", "project_type", "date_filed", "assistance_amount", "status", "version", "created_at"],
  insert: ["id", "submission_id", "applicant_name", "project_type", "date_filed", "assistance_amount", "status", "version", "created_by", "updated_by", "created_at", "updated_at"],
  update: ["applicant_name", "project_type", "date_filed", "assistance_amount", "status", "updated_by"],
} as const;

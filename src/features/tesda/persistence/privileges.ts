/** Candidate capabilities, not a live grant script. Explicit DEFAULT-filled
 * INSERT projection matches installed Drizzle. No ownership/future-table grants.
 * SQL capabilities are not end-user authorization; service checks remain vital.
 */
export const TESDA_RUNTIME_COLUMNS = {
  select: ["id", "trainee_name", "course", "training_provider", "schedule", "status", "version", "created_at"],
  insert: ["id", "submission_id", "trainee_name", "course", "training_provider", "schedule", "status", "version", "created_by", "updated_by", "created_at", "updated_at"],
  update: ["trainee_name", "course", "training_provider", "schedule", "status", "updated_by"],
} as const;

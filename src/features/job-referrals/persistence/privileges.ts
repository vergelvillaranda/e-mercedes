/** Candidate capabilities, not a live grant script. Explicit DEFAULT-filled
 * INSERT projection matches installed Drizzle. No ownership/future-table grants.
 * SQL capabilities are not end-user authorization; service checks remain vital.
 */
export const JOB_REFERRALS_RUNTIME_COLUMNS = {
  select: ["id", "applicant_name", "employer", "date_issued", "position", "status", "job_seeker_id", "version", "created_at"],
  insert: ["id", "submission_id", "applicant_name", "employer", "date_issued", "position", "status", "job_seeker_id", "version", "created_by", "updated_by", "created_at", "updated_at"],
  update: ["applicant_name", "employer", "date_issued", "position", "status", "job_seeker_id", "updated_by"],
} as const;

// Link validation needs UUID existence only, not Job Seekers names/contact/status.
export const JOB_REFERRALS_SEEKER_SELECT_COLUMNS = ["id"] as const;

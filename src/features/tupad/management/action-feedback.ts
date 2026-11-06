export const TUPAD_SUCCESS = {
  add: "Applicant added successfully.", edit: "Applicant updated successfully.",
  approve: "Applicant approved successfully.", not_approve: "Applicant marked as Not Approved.",
  reopen: "Application reopened for review.", archive: "Applicant moved to Recently Deleted. Restore within 3 days.",
  restore: "Applicant restored successfully.", purge: "Applicant permanently deleted.",
} as const;
export type TupadFeedbackAction = keyof typeof TUPAD_SUCCESS;
export const TUPAD_FAILURE = "The operation was not saved. Check your permissions, refresh the record, and try again.";
/** Success is emitted once, only after the server transaction returns ok. */
export async function confirmTupadAction(
  action: () => Promise<{ ok: boolean; error?: string }>, kind: TupadFeedbackAction,
  feedback: { success: (message: string) => void; error: (message: string) => void },
) {
  try {
    const result = await action();
    if (result.ok) feedback.success(TUPAD_SUCCESS[kind]);
    else feedback.error(result.error === "conflict" ? "The record changed or its recovery deadline passed. Refresh and try again."
      : result.error === "review_required" ? "A matching record exists. Review it, then confirm only if this is a separate participation."
      : result.error === "duplicate" ? "This submission was already saved. Refresh the directory before submitting again."
      : result.error === "validation" ? "Check the applicant fields and selected batch. The operation was not saved."
      : TUPAD_FAILURE);
    return { ok: result.ok, reason: result.error };
  } catch { feedback.error(TUPAD_FAILURE); return { ok: false, reason: "unavailable" }; }
}

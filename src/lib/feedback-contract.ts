export type FeedbackContext = { scope: "demonstration" | "draft"; subject: "record" | "event" | "profile" | "request" };
export const FEEDBACK_FAILURES = {
  validation: "Review the highlighted fields before continuing.",
  forbidden: "This operation is not permitted.",
  conflict: "This submission was already saved or changed. Reopen the form before trying again.",
  unavailable: "Changes could not be saved. Please try again.",
} as const;
export function feedbackSuccessMessage(context: FeedbackContext, mode: "create" | "edit") {
  if (context.scope === "draft") return { title: "Draft reviewed — not applied", description: "No account, permission or database changes were made." };
  return { title: `Demonstration ${context.subject} ${mode === "create" ? "created" : "updated"}`,
    description: "Temporary preview only. No live database changes; reloading or leaving clears this preview." };
}

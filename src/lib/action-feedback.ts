"use client";
import { toast } from "sonner";
import { FEEDBACK_FAILURES, feedbackSuccessMessage, type FeedbackContext } from "./feedback-contract";
export type { FeedbackContext } from "./feedback-contract";
export function notifyActionSuccess(context: FeedbackContext, mode: "create" | "edit", id: string) {
  const message = feedbackSuccessMessage(context, mode);
  toast.success(message.title, { id, description: message.description });
}
export function notifyActionFailure(reason: string | undefined, id: string) {
  const category = reason === "forbidden" || reason === "conflict" || reason === "validation" ? reason : "unavailable";
  toast.error(FEEDBACK_FAILURES[category], { id });
}

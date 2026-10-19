"use client";

import { FeedbackState } from "@/components/feedback/feedback-state";
import { Button } from "@/components/ui/button";

export default function Error({ reset }: { reset: () => void }) {
  return <div role="alert"><FeedbackState variant="error" title="Job Referrals records unavailable" description="The records could not be displayed. Please try again."
    action={<Button type="button" variant="outline" onClick={reset}>Try again</Button>} /></div>;
}

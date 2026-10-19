"use client";

import { FeedbackState } from "@/components/feedback/feedback-state";
import { Button } from "@/components/ui/button";

export default function Error({ reset }: { reset: () => void }) {
  return <div role="alert"><FeedbackState variant="error" title="Dashboard unavailable" description="The overview could not be displayed. Please try again."
    action={<Button variant="outline" onClick={reset}>Try again</Button>} /></div>;
}

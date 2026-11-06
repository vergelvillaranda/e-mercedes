"use client";
import { FeedbackState } from "@/components/feedback/feedback-state";
import { Button } from "@/components/ui/button";
export default function Error({reset}:{reset:()=>void}) {
  return <div><FeedbackState title="SPES records unavailable" description="The database or your program access could not be verified. No sample records are substituted."/><Button variant="outline" onClick={reset}>Try again</Button></div>;
}

"use client";
import { FeedbackState } from "@/components/feedback/feedback-state";
import { Button } from "@/components/ui/button";
export default function Error({retry}:{retry:()=>void}) {
  return <div role="alert"><FeedbackState variant="error" title="TUPAD records unavailable" description="The database request could not be completed. Check your connection and try again. No demonstration records are substituted." action={<Button variant="outline" onClick={retry}>Try again</Button>}/></div>;
}

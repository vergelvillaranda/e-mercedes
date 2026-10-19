"use client";
import { Button } from "@/components/ui/button";
export default function Error({ reset }: { reset: () => void }) {
  return <section className="rounded-lg border p-6"><h1 className="font-heading text-xl">Profile unavailable</h1><p role="alert" className="my-3 text-sm text-muted-foreground">Your profile could not be displayed. Please try again.</p><Button type="button" onClick={reset}>Try again</Button></section>;
}

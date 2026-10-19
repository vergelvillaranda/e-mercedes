"use client";
import { RecordFormDialog } from "@/components/records/record-form-dialog";
import { z } from "zod";
const schema = z.object({ label: z.string().min(1, "Enter a demonstration label.") });
export function FeedbackFixture() {
  return <section className="mt-6 rounded-xl border bg-card p-4" aria-label="Isolated feedback checks">
    <h2 className="mb-3 font-semibold">Isolated feedback checks</h2>
    <RecordFormDialog allowed mode="create" title="Feedback demonstration" description="Synthetic validation and failure checks only. No persistence."
      triggerLabel="Open feedback checks" schema={schema} fields={[{ name: "label", label: "Demonstration label" }]} defaultValues={{ label: "" }}
      feedback={{ scope: "demonstration", subject: "record" }} successMessage={false}
      onSave={async ({ label }) => {
        if (label === "denied") return { ok: false, reason: "forbidden" };
        if (label === "failure") throw new Error("SYNTHETIC_PRIVATE_PROVIDER_DETAIL");
        return { ok: true };
      }} />
  </section>;
}

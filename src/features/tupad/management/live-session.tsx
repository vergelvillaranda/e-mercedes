"use client";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { confirmTupadAction, type TupadFeedbackAction } from "./action-feedback";
import { useRef, type ReactNode } from "react";
import { TupadManagementContext, type Session } from "./session";
import type { ManagedCapabilities } from "./temporary-workflow";
import { createManagedTupadRecord, editManagedTupadRecord, decideManagedTupadApplication, getManagedTupadDetail, deleteManagedTupadApplicant, restoreManagedTupadApplicant } from "./actions";

export function LiveTupadSession({ capabilities, children }: { capabilities: ManagedCapabilities; children: ReactNode }) {
  const router = useRouter();
  const running = useRef(new Set<string>());
  async function save(kind: TupadFeedbackAction, action: (input: unknown) => Promise<{ ok: boolean; error?: string }>, input: unknown) {
    const record = input && typeof input === "object" && "id" in input ? String(input.id) : "new";
    const key = `tupad-${kind}-${record}`;
    if (running.current.has(key)) return { ok: false, reason: "pending" };
    running.current.add(key);
    try {
      const result = await confirmTupadAction(() => action(input), kind, {
        success: message => toast.success(message, { id: key }), error: message => toast.error(message, { id: key }),
      });
      if (result.ok) router.refresh();
      return result;
    } finally { running.current.delete(key); }
  }
  const session: Session = {
    capabilities, persistent: true, records: [],
    add: input => save("add", createManagedTupadRecord, input),
    edit: input => save("edit", editManagedTupadRecord, input),
    decide: input => save(input.action, decideManagedTupadApplication, input),
    trash: (action, input) => save(action, action === "archive" ? deleteManagedTupadApplicant : restoreManagedTupadApplicant, input),
    detail: async (id, directory) => {
      const result = await getManagedTupadDetail({ id, directory });
      if (!result.ok) throw new Error("Record details are unavailable. Please retry.");
      return result.data;
    },
  };
  return <TupadManagementContext.Provider value={session}>{children}</TupadManagementContext.Provider>;
}

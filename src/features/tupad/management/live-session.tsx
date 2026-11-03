"use client";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { TupadManagementContext, type Session } from "./session";
import type { ManagedCapabilities } from "./temporary-workflow";
import { createManagedTupadRecord, editManagedTupadRecord, decideManagedTupadApplication, getManagedTupadDetail } from "./actions";

export function LiveTupadSession({ capabilities, children }: { capabilities: ManagedCapabilities; children: ReactNode }) {
  const router = useRouter();
  async function save(action: (input: unknown) => Promise<{ ok: boolean; error?: string }>, input: unknown) {
    const result = await action(input);
    if (result.ok) router.refresh();
    return { ok: result.ok, reason: result.error };
  }
  const session: Session = {
    capabilities, persistent: true, records: [],
    add: input => save(createManagedTupadRecord, input),
    edit: input => save(editManagedTupadRecord, input),
    decide: input => save(decideManagedTupadApplication, input),
    detail: async (id, directory) => {
      const result = await getManagedTupadDetail({ id, directory });
      if (!result.ok) throw new Error("Record details are unavailable. Please retry.");
      return result.data;
    },
  };
  return <TupadManagementContext.Provider value={session}>{children}</TupadManagementContext.Provider>;
}

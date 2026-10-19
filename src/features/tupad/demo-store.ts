import type { TupadDemoRecord } from "./demo-records";
import type { TupadDemoCapabilities } from "./demo-capabilities";
import { TUPAD_FORM_SCHEMA, demoRecordFromForm } from "./form-validation";
import { z } from "zod";

export type DemoSaveResult = { ok: true; id: string } | { ok: false; reason: "invalid" | "conflict" | "forbidden" | "missing" };

/** A per-mounted-workspace sandbox. No module singleton, network, disk, browser
 * storage or real-data adapter. Capability and schema checks happen at each
 * operation too. Client checks can be tampered with: this is NOT DB authorization.
 */
export function createTupadDemoStore(initial: readonly TupadDemoRecord[]) {
  if (initial.some(record => record.demonstration !== true)) throw new Error("Synthetic records required.");
  const freeze = (records: readonly TupadDemoRecord[]) => Object.freeze(records.map(record => Object.freeze({ ...record })));
  let records = freeze(initial);
  const serverSnapshot = records;
  let nextId = Math.max(0, ...initial.map(record => Number(record.id.match(/^demo-tupad-(\d+)$/)?.[1] || 0))) + 1;
  const listeners = new Set<() => void>();
  const submissions = new Set<string>();
  function save(mode: "create" | "update", input: unknown, capabilities: TupadDemoCapabilities, id?: string, submissionId?: string): DemoSaveResult {
    if (!capabilities.view || !(mode === "create" ? capabilities.create : capabilities.update)) return { ok: false, reason: "forbidden" };
    if (mode === "update" && !records.some(record => record.id === id)) return { ok: false, reason: "missing" };
    const parsed = TUPAD_FORM_SCHEMA.safeParse(input);
    if (!parsed.success) return { ok: false, reason: "invalid" };
    if (mode === "create" && !z.uuid().safeParse(submissionId).success) return { ok: false, reason: "invalid" };
    if (mode === "create" && submissions.has(submissionId!.toLowerCase())) return { ok: false, reason: "conflict" };
    const recordId = mode === "create" ? `demo-tupad-${nextId++}` : id!;
    const record = demoRecordFromForm(recordId, parsed.data);
    if (mode === "update") {
      const previous = records.find(existing => existing.id === id)!;
      record.sourceFile = previous.sourceFile; record.sourceSheet = previous.sourceSheet;
    } else submissions.add(submissionId!.toLowerCase());
    records = freeze(mode === "create" ? [...records, record] : records.map(existing => existing.id === id ? record : existing));
    listeners.forEach(listener => listener());
    return { ok: true, id: recordId };
  }
  return {
    getSnapshot: () => records, getServerSnapshot: () => serverSnapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    create: (input: unknown, capabilities: TupadDemoCapabilities, submissionId: string) => save("create", input, capabilities, undefined, submissionId),
    update: (id: string, input: unknown, capabilities: TupadDemoCapabilities) => save("update", input, capabilities, id),
  };
}

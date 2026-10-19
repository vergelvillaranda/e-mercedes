import { z } from "zod";
import type { OfwDemoCapabilities } from "./demo-capabilities";
import { findOfwDemoRecord, type OfwDemoRecord } from "./demo-records";
import { OFW_FORM_SCHEMA, ofwFormDefaults, ofwRecordFromForm } from "./form-validation";

export type OfwDemoSaveResult = { ok: true; id: string } | { ok: false; reason: "invalid" | "conflict" | "forbidden" | "missing" };

/** Per-mounted workspace only: no network, storage, singleton or DB adapter.
 * Client capability checks are tamperable and NEVER authorize a server write.
 */
export function createOfwDemoStore(initial: readonly OfwDemoRecord[]) {
  if (new Set(initial.map(record => record.id)).size !== initial.length || initial.some(record =>
    !findOfwDemoRecord([record], record.id) || !OFW_FORM_SCHEMA.safeParse(ofwFormDefaults(record)).success)) {
    throw new Error("Valid synthetic OFW fixtures required.");
  }
  const freeze = (rows: readonly OfwDemoRecord[]) => Object.freeze(rows.map(row => Object.freeze({ ...row })));
  let records = freeze(initial);
  const serverSnapshot = records;
  let nextId = Math.max(0, ...initial.map(record => Number(record.id.slice("demo-ofw-".length)))) + 1;
  const submissions = new Set<string>();
  const listeners = new Set<() => void>();
  function save(mode: "create" | "update", input: unknown, capabilities: OfwDemoCapabilities, id?: string, submissionId?: string): OfwDemoSaveResult {
    if (!capabilities.view || !(mode === "create" ? capabilities.create : capabilities.update)) return { ok: false, reason: "forbidden" };
    if (mode === "update" && !findOfwDemoRecord(records, id)) return { ok: false, reason: "missing" };
    const parsed = OFW_FORM_SCHEMA.safeParse(input);
    if (!parsed.success || (mode === "create" && !z.uuid().safeParse(submissionId).success)) return { ok: false, reason: "invalid" };
    if (mode === "create" && submissions.has(submissionId!.toLowerCase())) return { ok: false, reason: "conflict" };
    const recordId = mode === "create" ? `demo-ofw-${nextId++}` : id!;
    const record = ofwRecordFromForm(recordId, parsed.data);
    if (mode === "create") submissions.add(submissionId!.toLowerCase());
    records = freeze(mode === "create" ? [...records, record] : records.map(row => row.id === recordId ? record : row));
    listeners.forEach(listener => listener());
    return { ok: true, id: recordId };
  }
  return {
    getSnapshot: () => records, getServerSnapshot: () => serverSnapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    create: (input: unknown, capabilities: OfwDemoCapabilities, submissionId: string) => save("create", input, capabilities, undefined, submissionId),
    update: (id: string, input: unknown, capabilities: OfwDemoCapabilities) => save("update", input, capabilities, id),
  };
}

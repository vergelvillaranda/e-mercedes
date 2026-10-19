import { z } from "zod";
import type { SpesDemoCapabilities } from "./demo-capabilities";
import { findSpesDemoRecord, type SpesDemoRecord } from "./demo-records";
import { SPES_FORM_SCHEMA, spesFormDefaults, spesRecordFromForm } from "./form-validation";

export type SpesDemoSaveResult = { ok: true; id: string } | { ok: false; reason: "invalid" | "conflict" | "forbidden" | "missing" };

/** Per-mounted workspace only: no network, storage, singleton or DB adapter.
 * Client capability checks are tamperable and NEVER authorize a server write.
 */
export function createSpesDemoStore(initial: readonly SpesDemoRecord[]) {
  if (new Set(initial.map(record => record.id)).size !== initial.length || initial.some(record =>
    !findSpesDemoRecord([record], record.id) || !SPES_FORM_SCHEMA.safeParse(spesFormDefaults(record)).success)) {
    throw new Error("Valid synthetic SPES fixtures required.");
  }
  const freeze = (rows: readonly SpesDemoRecord[]) => Object.freeze(rows.map(row => Object.freeze({ ...row })));
  let records = freeze(initial);
  const serverSnapshot = records;
  let nextId = Math.max(0, ...initial.map(record => Number(record.id.slice("demo-spes-".length)))) + 1;
  const submissions = new Set<string>();
  const listeners = new Set<() => void>();
  function save(mode: "create" | "update", input: unknown, capabilities: SpesDemoCapabilities, id?: string, submissionId?: string): SpesDemoSaveResult {
    if (!capabilities.view || !(mode === "create" ? capabilities.create : capabilities.update)) return { ok: false, reason: "forbidden" };
    if (mode === "update" && !findSpesDemoRecord(records, id)) return { ok: false, reason: "missing" };
    const parsed = SPES_FORM_SCHEMA.safeParse(input);
    if (!parsed.success || (mode === "create" && !z.uuid().safeParse(submissionId).success)) return { ok: false, reason: "invalid" };
    if (mode === "create" && submissions.has(submissionId!.toLowerCase())) return { ok: false, reason: "conflict" };
    const recordId = mode === "create" ? `demo-spes-${nextId++}` : id!;
    const record = spesRecordFromForm(recordId, parsed.data);
    if (mode === "create") submissions.add(submissionId!.toLowerCase());
    records = freeze(mode === "create" ? [...records, record] : records.map(row => row.id === recordId ? record : row));
    listeners.forEach(listener => listener());
    return { ok: true, id: recordId };
  }
  return {
    getSnapshot: () => records, getServerSnapshot: () => serverSnapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    create: (input: unknown, capabilities: SpesDemoCapabilities, submissionId: string) => save("create", input, capabilities, undefined, submissionId),
    update: (id: string, input: unknown, capabilities: SpesDemoCapabilities) => save("update", input, capabilities, id),
  };
}

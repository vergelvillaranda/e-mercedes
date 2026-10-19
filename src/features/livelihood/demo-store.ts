import { z } from "zod";
import type { LivelihoodDemoCapabilities } from "./demo-capabilities";
import { findLivelihoodDemoRecord, type LivelihoodDemoRecord } from "./demo-records";
import { LIVELIHOOD_FORM_SCHEMA, livelihoodFormDefaults, livelihoodRecordFromForm } from "./form-validation";

export type LivelihoodDemoSaveResult = { ok: true; id: string } | { ok: false; reason: "invalid" | "conflict" | "forbidden" | "missing" };

/** Per-mounted workspace only: no network, storage, singleton or DB adapter.
 * Client capability checks are tamperable and NEVER authorize a server write.
 */
export function createLivelihoodDemoStore(initial: readonly LivelihoodDemoRecord[]) {
  if (new Set(initial.map(record => record.id)).size !== initial.length || initial.some(record =>
    !findLivelihoodDemoRecord([record], record.id) || !LIVELIHOOD_FORM_SCHEMA.safeParse(livelihoodFormDefaults(record)).success)) {
    throw new Error("Valid synthetic Livelihood fixtures required.");
  }
  const freeze = (rows: readonly LivelihoodDemoRecord[]) => Object.freeze(rows.map(row => Object.freeze({ ...row })));
  let records = freeze(initial);
  const serverSnapshot = records;
  let nextId = Math.max(0, ...initial.map(record => Number(record.id.slice("demo-livelihood-".length)))) + 1;
  const submissions = new Set<string>();
  const listeners = new Set<() => void>();
  function save(mode: "create" | "update", input: unknown, capabilities: LivelihoodDemoCapabilities, id?: string, submissionId?: string): LivelihoodDemoSaveResult {
    if (!capabilities.view || !(mode === "create" ? capabilities.create : capabilities.update)) return { ok: false, reason: "forbidden" };
    if (mode === "update" && !findLivelihoodDemoRecord(records, id)) return { ok: false, reason: "missing" };
    const parsed = LIVELIHOOD_FORM_SCHEMA.safeParse(input);
    if (!parsed.success || (mode === "create" && !z.uuid().safeParse(submissionId).success)) return { ok: false, reason: "invalid" };
    if (mode === "create" && submissions.has(submissionId!.toLowerCase())) return { ok: false, reason: "conflict" };
    const recordId = mode === "create" ? `demo-livelihood-${nextId++}` : id!;
    const record = livelihoodRecordFromForm(recordId, parsed.data);
    if (mode === "create") submissions.add(submissionId!.toLowerCase());
    records = freeze(mode === "create" ? [...records, record] : records.map(row => row.id === recordId ? record : row));
    listeners.forEach(listener => listener());
    return { ok: true, id: recordId };
  }
  return {
    getSnapshot: () => records, getServerSnapshot: () => serverSnapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    create: (input: unknown, capabilities: LivelihoodDemoCapabilities, submissionId: string) => save("create", input, capabilities, undefined, submissionId),
    update: (id: string, input: unknown, capabilities: LivelihoodDemoCapabilities) => save("update", input, capabilities, id),
  };
}

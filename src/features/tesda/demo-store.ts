import { z } from "zod";
import type { TesdaDemoCapabilities } from "./demo-capabilities";
import { findTesdaDemoRecord, type TesdaDemoRecord } from "./demo-records";
import { TESDA_FORM_SCHEMA, tesdaFormDefaults, tesdaRecordFromForm } from "./form-validation";

export type TesdaDemoSaveResult = { ok: true; id: string } | { ok: false; reason: "invalid" | "conflict" | "forbidden" | "missing" };

/** Per-mounted workspace only: no network, storage, singleton or DB adapter.
 * Client capability checks are tamperable and NEVER authorize a server write.
 */
export function createTesdaDemoStore(initial: readonly TesdaDemoRecord[]) {
  if (new Set(initial.map(record => record.id)).size !== initial.length || initial.some(record =>
    !findTesdaDemoRecord([record], record.id) || !TESDA_FORM_SCHEMA.safeParse(tesdaFormDefaults(record)).success)) {
    throw new Error("Valid synthetic TESDA fixtures required.");
  }
  const freeze = (rows: readonly TesdaDemoRecord[]) => Object.freeze(rows.map(row => Object.freeze({ ...row })));
  let records = freeze(initial);
  const serverSnapshot = records;
  let nextId = Math.max(0, ...initial.map(record => Number(record.id.slice("demo-tesda-".length)))) + 1;
  const submissions = new Set<string>();
  const listeners = new Set<() => void>();
  function save(mode: "create" | "update", input: unknown, capabilities: TesdaDemoCapabilities, id?: string, submissionId?: string): TesdaDemoSaveResult {
    if (!capabilities.view || !(mode === "create" ? capabilities.create : capabilities.update)) return { ok: false, reason: "forbidden" };
    if (mode === "update" && !findTesdaDemoRecord(records, id)) return { ok: false, reason: "missing" };
    const parsed = TESDA_FORM_SCHEMA.safeParse(input);
    if (!parsed.success || (mode === "create" && !z.uuid().safeParse(submissionId).success)) return { ok: false, reason: "invalid" };
    if (mode === "create" && submissions.has(submissionId!.toLowerCase())) return { ok: false, reason: "conflict" };
    const recordId = mode === "create" ? `demo-tesda-${nextId++}` : id!;
    const record = tesdaRecordFromForm(recordId, parsed.data);
    if (mode === "create") submissions.add(submissionId!.toLowerCase());
    records = freeze(mode === "create" ? [...records, record] : records.map(row => row.id === recordId ? record : row));
    listeners.forEach(listener => listener());
    return { ok: true, id: recordId };
  }
  return {
    getSnapshot: () => records, getServerSnapshot: () => serverSnapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    create: (input: unknown, capabilities: TesdaDemoCapabilities, submissionId: string) => save("create", input, capabilities, undefined, submissionId),
    update: (id: string, input: unknown, capabilities: TesdaDemoCapabilities) => save("update", input, capabilities, id),
  };
}

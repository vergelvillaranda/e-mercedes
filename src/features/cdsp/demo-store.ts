import { z } from "zod";
import type { CdspDemoCapabilities } from "./demo-capabilities";
import { findCdspDemoRecord, type CdspDemoRecord } from "./demo-records";
import { CDSP_FORM_SCHEMA, cdspFormDefaults, cdspRecordFromForm } from "./form-validation";

export type CdspDemoSaveResult = { ok: true; id: string } | { ok: false; reason: "invalid" | "conflict" | "forbidden" | "missing" };

/** Per-mounted workspace only: no network, storage, singleton or DB adapter.
 * Client capability checks are tamperable and NEVER authorize a server write.
 */
export function createCdspDemoStore(initial: readonly CdspDemoRecord[]) {
  if (new Set(initial.map(record => record.id)).size !== initial.length || initial.some(record =>
    !findCdspDemoRecord([record], record.id) || !CDSP_FORM_SCHEMA.safeParse(cdspFormDefaults(record)).success)) {
    throw new Error("Valid synthetic CDSP fixtures required.");
  }
  const freeze = (rows: readonly CdspDemoRecord[]) => Object.freeze(rows.map(row => Object.freeze({ ...row })));
  let records = freeze(initial);
  const serverSnapshot = records;
  let nextId = Math.max(0, ...initial.map(record => Number(record.id.slice("demo-cdsp-".length)))) + 1;
  const submissions = new Set<string>();
  const listeners = new Set<() => void>();
  function save(mode: "create" | "update", input: unknown, capabilities: CdspDemoCapabilities, id?: string, submissionId?: string): CdspDemoSaveResult {
    if (!capabilities.view || !(mode === "create" ? capabilities.create : capabilities.update)) return { ok: false, reason: "forbidden" };
    if (mode === "update" && !findCdspDemoRecord(records, id)) return { ok: false, reason: "missing" };
    const parsed = CDSP_FORM_SCHEMA.safeParse(input);
    if (!parsed.success || (mode === "create" && !z.uuid().safeParse(submissionId).success)) return { ok: false, reason: "invalid" };
    if (mode === "create" && submissions.has(submissionId!.toLowerCase())) return { ok: false, reason: "conflict" };
    const recordId = mode === "create" ? `demo-cdsp-${nextId++}` : id!;
    const record = cdspRecordFromForm(recordId, parsed.data);
    if (mode === "create") submissions.add(submissionId!.toLowerCase());
    records = freeze(mode === "create" ? [...records, record] : records.map(row => row.id === recordId ? record : row));
    listeners.forEach(listener => listener());
    return { ok: true, id: recordId };
  }
  return {
    getSnapshot: () => records, getServerSnapshot: () => serverSnapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    create: (input: unknown, capabilities: CdspDemoCapabilities, submissionId: string) => save("create", input, capabilities, undefined, submissionId),
    update: (id: string, input: unknown, capabilities: CdspDemoCapabilities) => save("update", input, capabilities, id),
  };
}

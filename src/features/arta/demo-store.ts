import { z } from "zod";
import type { ArtaDemoCapabilities } from "./demo-capabilities";
import { findArtaDemoRecord, type ArtaDemoRecord } from "./demo-records";
import { ARTA_FORM_SCHEMA, artaFormDefaults, artaRecordFromForm } from "./form-validation";

export type ArtaDemoSaveResult = { ok: true; id: string } | { ok: false; reason: "invalid" | "conflict" | "forbidden" | "missing" };

/** Per-mounted workspace only: no network, storage, singleton or DB adapter.
 * Client capability checks are tamperable and NEVER authorize a server write.
 */
export function createArtaDemoStore(initial: readonly ArtaDemoRecord[]) {
  if (new Set(initial.map(record => record.id)).size !== initial.length || initial.some(record =>
    !findArtaDemoRecord([record], record.id) || !ARTA_FORM_SCHEMA.safeParse(artaFormDefaults(record)).success)) {
    throw new Error("Valid synthetic ARTA fixtures required.");
  }
  const freeze = (rows: readonly ArtaDemoRecord[]) => Object.freeze(rows.map(row => Object.freeze({ ...row })));
  let records = freeze(initial);
  const serverSnapshot = records;
  let nextId = Math.max(0, ...initial.map(record => Number(record.id.slice("demo-arta-".length)))) + 1;
  const submissions = new Set<string>();
  const listeners = new Set<() => void>();
  function save(mode: "create" | "update", input: unknown, capabilities: ArtaDemoCapabilities, id?: string, submissionId?: string): ArtaDemoSaveResult {
    if (!capabilities.view || !(mode === "create" ? capabilities.create : capabilities.update)) return { ok: false, reason: "forbidden" };
    if (mode === "update" && !findArtaDemoRecord(records, id)) return { ok: false, reason: "missing" };
    const parsed = ARTA_FORM_SCHEMA.safeParse(input);
    if (!parsed.success || (mode === "create" && !z.uuid().safeParse(submissionId).success)) return { ok: false, reason: "invalid" };
    if (mode === "create" && submissions.has(submissionId!.toLowerCase())) return { ok: false, reason: "conflict" };
    const recordId = mode === "create" ? `demo-arta-${nextId++}` : id!;
    const record = artaRecordFromForm(recordId, parsed.data);
    if (mode === "create") submissions.add(submissionId!.toLowerCase());
    records = freeze(mode === "create" ? [...records, record] : records.map(row => row.id === recordId ? record : row));
    listeners.forEach(listener => listener());
    return { ok: true, id: recordId };
  }
  return {
    getSnapshot: () => records, getServerSnapshot: () => serverSnapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    create: (input: unknown, capabilities: ArtaDemoCapabilities, submissionId: string) => save("create", input, capabilities, undefined, submissionId),
    update: (id: string, input: unknown, capabilities: ArtaDemoCapabilities) => save("update", input, capabilities, id),
  };
}

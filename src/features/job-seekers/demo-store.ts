import { z } from "zod";
import type { JobSeekerDemoCapabilities } from "./demo-capabilities";
import { findJobSeekerDemoRecord, type JobSeekerDemoRecord } from "./demo-records";
import { JOB_SEEKERS_FORM_SCHEMA, jobSeekerFormDefaults, jobSeekerRecordFromForm } from "./form-validation";

export type JobSeekerDemoSaveResult = { ok: true; id: string } | { ok: false; reason: "invalid" | "conflict" | "forbidden" | "missing" };

/** Per-mounted workspace only: no network, storage, singleton or DB adapter.
 * Client capability checks are tamperable and NEVER authorize a server write.
 */
export function createJobSeekerDemoStore(initial: readonly JobSeekerDemoRecord[]) {
  if (new Set(initial.map(record => record.id.toLowerCase())).size !== initial.length || initial.some(record =>
    !findJobSeekerDemoRecord([record], record.id) || !JOB_SEEKERS_FORM_SCHEMA.safeParse(jobSeekerFormDefaults(record)).success)) {
    throw new Error("Valid synthetic job-seeker fixtures required.");
  }
  const freeze = (rows: readonly JobSeekerDemoRecord[]) => Object.freeze(rows.map(row => Object.freeze({ ...row })));
  let records = freeze(initial);
  const serverSnapshot = records;
  const submissions = new Set<string>();
  const listeners = new Set<() => void>();
  function save(mode: "create" | "update", input: unknown, capabilities: JobSeekerDemoCapabilities, id?: string, submissionId?: string): JobSeekerDemoSaveResult {
    if (!capabilities.view || !(mode === "create" ? capabilities.create : capabilities.update)) return { ok: false, reason: "forbidden" };
    const existing = mode === "update" ? findJobSeekerDemoRecord(records, id) : null;
    if (mode === "update" && !existing) return { ok: false, reason: "missing" };
    const parsed = JOB_SEEKERS_FORM_SCHEMA.safeParse(input);
    if (!parsed.success || (mode === "create" && !z.uuid().safeParse(submissionId).success)) return { ok: false, reason: "invalid" };
    if (mode === "create" && submissions.has(submissionId!.toLowerCase())) return { ok: false, reason: "conflict" };
    const recordId = mode === "create" ? crypto.randomUUID() : existing!.id;
    if (mode === "create" && records.some(row => row.id.toLowerCase() === recordId.toLowerCase())) return { ok: false, reason: "conflict" };
    const record = jobSeekerRecordFromForm(recordId, parsed.data);
    if (mode === "create") submissions.add(submissionId!.toLowerCase());
    records = freeze(mode === "create" ? [...records, record] : records.map(row => row.id === recordId ? record : row));
    listeners.forEach(listener => listener());
    return { ok: true, id: recordId };
  }
  return {
    getSnapshot: () => records, getServerSnapshot: () => serverSnapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    create: (input: unknown, capabilities: JobSeekerDemoCapabilities, submissionId: string) => save("create", input, capabilities, undefined, submissionId),
    update: (id: string, input: unknown, capabilities: JobSeekerDemoCapabilities) => save("update", input, capabilities, id),
  };
}

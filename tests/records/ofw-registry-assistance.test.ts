import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  ofwAssistanceInput,
  ofwAssistanceQuery,
} from "../../src/features/ofw-registry/model";

const validInput = () => ({
  recordId: randomUUID(),
  requestId: randomUUID(),
  assistanceType: "Documentation support",
  providedOn: "2026-12-16",
  details: "Helped prepare the required documents.",
  outcome: "Documents submitted",
});

test("OFW assistance accepts bounded assistance details and optional outcome", () => {
  assert.deepEqual(ofwAssistanceInput.parse(validInput()).assistanceType, "Documentation support");
  assert.equal(ofwAssistanceInput.parse({ ...validInput(), outcome: null }).outcome, null);
});

test("OFW assistance rejects invalid dates, blank details, control characters, and extra fields", () => {
  for (const patch of [
    { providedOn: "2026-02-30" },
    { providedOn: "16-12-2026" },
    { assistanceType: " " },
    { details: "" },
    { outcome: "" },
    { details: "line one\nline two" },
    { actorId: randomUUID() },
    { amount: 1000 },
  ]) {
    assert.equal(ofwAssistanceInput.safeParse({ ...validInput(), ...patch }).success, false);
  }
});

test("OFW assistance listing accepts only bounded search and paging inputs", () => {
  assert.deepEqual(ofwAssistanceQuery.parse({}), { search: "", page: 1, pageSize: 20 });
  for (const input of [
    { page: 0 },
    { pageSize: 1000 },
    { search: "x".repeat(201) },
    { actorId: randomUUID() },
  ]) {
    assert.equal(ofwAssistanceQuery.safeParse(input).success, false);
  }
});

test("OFW assistance migration is proposal-only, audited, append-only, and tied to active registered people", () => {
  const migration = readFileSync(
    "src/features/ofw-registry/migrations/0002_ofw_assistance_proposal.sql",
    "utf8",
  );
  assert.match(migration, /PROPOSAL ONLY/);
  assert.match(migration, /record_id uuid NOT NULL REFERENCES app\.ofw_applicants\(id\)/);
  assert.match(migration, /request_id uuid NOT NULL UNIQUE/);
  assert.match(migration, /actor:=app\.ofw_actor\(\)/);
  assert.match(migration, /deleted_at IS NULL FOR SHARE/);
  assert.match(migration, /INSERT INTO app\.audit_logs/);
  assert.match(migration, /BEFORE UPDATE OR DELETE ON app\.ofw_assistance/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
});

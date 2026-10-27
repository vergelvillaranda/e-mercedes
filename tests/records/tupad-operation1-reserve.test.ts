import test from "node:test";
import assert from "node:assert/strict";
import type postgres from "postgres";
import { reserveOperation1, Operation1Error } from "../../scripts/lib/tupad-operation1";

function fixture(overrides: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const pinned = { unsafe: async (text: string) => { calls.push(text); return Object.assign([{ value: 7 }], { command: "SELECT" }); }, release: () => calls.push("release") };
  const client = { options: { max: 1, prepare: false },
    unsafe: async (text: string) => { calls.push(text); },
    reserve: async () => { calls.push("reserve"); return pinned; },
    end: async (options: {timeout: number}) => { assert.equal(options.timeout, 0); calls.push("end"); }, ...overrides } as unknown as postgres.Sql;
  return { client, calls, pinned };
}
const code = (expected: string) => (error: unknown) => error instanceof Operation1Error && error.code === expected
  && error.state === "not_started" && !error.message.includes("SYNTHETIC-PRIVATE");

test("read-only warm-up precedes reservation; successful wire stays pinned and release is explicit", async () => {
  const { client, calls } = fixture(), result = await reserveOperation1(client, 100);
  assert.deepEqual(calls, ["SELECT 1 AS operation1_connection_probe", "reserve"]);
  assert.deepEqual(await result.wire.query("SELECT 7"), { rows: [{ value: 7 }], command: "SELECT" });
  result.release(); assert.deepEqual(calls.slice(-2), ["SELECT 7", "release"]); assert.equal(calls.includes("end"), false);
});
test("hung startup probe is bounded, closes the client once and never reserves or starts a transaction", async () => {
  let ended = 0, reserved = 0;
  const { client } = fixture({ unsafe: () => new Promise(() => {}), reserve: () => { reserved++; }, end: async () => { ended++; } });
  await assert.rejects(reserveOperation1(client, 20), code("CONNECTION_ACQUISITION_TIMEOUT"));
  assert.equal(ended, 1); assert.equal(reserved, 0);
});
test("hung reservation is bounded; a late completion is released, not used or retried", async () => {
  let finish!: (value: unknown) => void, reservations = 0, ended = 0, released = 0;
  const { client } = fixture({ reserve: () => { reservations++; return new Promise(resolve => { finish = resolve; }); }, end: async () => { ended++; } });
  await assert.rejects(reserveOperation1(client, 20), code("CONNECTION_ACQUISITION_TIMEOUT"));
  finish({ release: () => { released++; } }); await new Promise(resolve => setImmediate(resolve));
  assert.equal(reservations, 1); assert.equal(ended, 1); assert.equal(released, 1);
});
test("connection errors are sanitized, closed and never retried", async () => {
  let ended = 0;
  const { client } = fixture({ unsafe: async () => { throw Error("SYNTHETIC-PRIVATE credential detail"); }, end: async () => { ended++; } });
  await assert.rejects(reserveOperation1(client), code("CONNECTION_ACQUISITION_FAILED")); assert.equal(ended, 1);
});
test("cleanup failure is explicit and cannot be reported as successful acquisition", async () => {
  const { client } = fixture({ unsafe: async () => { throw Error(); }, end: async () => { throw Error("SYNTHETIC-PRIVATE cleanup"); } });
  await assert.rejects(reserveOperation1(client), code("CONNECTION_CLEANUP_UNCONFIRMED"));
});
test("invalid deadline or non-dedicated pool fails closed before any probe or reservation", async () => {
  for (const timeout of [0, -1, Infinity, 10001]) {
    const { client, calls } = fixture(); await assert.rejects(reserveOperation1(client, timeout), code("CONNECTION_ACQUISITION_FAILED"));
    assert.deepEqual(calls, []);
  }
  const { client, calls } = fixture({ options: { max: 2, prepare: false } });
  await assert.rejects(reserveOperation1(client), code("CONNECTION_ACQUISITION_FAILED")); assert.deepEqual(calls, []);
});

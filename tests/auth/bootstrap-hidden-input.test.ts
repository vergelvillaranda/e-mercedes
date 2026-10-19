import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import type { ReadStream, WriteStream } from "node:tty";
import { HiddenInputDecoder, hiddenPrompt } from "../../scripts/bootstrap-hidden-input";
import { BootstrapFailure } from "../../scripts/bootstrap-diagnostics";

const encode = (value: string) => Buffer.from(value, "utf8");
const codeIs = (code: string) => (error: unknown) => error instanceof BootstrapFailure && error.code === code;
test("hidden decoder submits exact input only on Enter", () => {
  const decoder = new HiddenInputDecoder();
  assert.deepEqual(decoder.feed(encode(" untouched input ")), { done: false });
  assert.deepEqual(decoder.feed(encode("\r")), { done: true, value: " untouched input " });
  assert.deepEqual(decoder.feed(encode("ignored")), { done: true });
});
test("bracketed paste strips markers and preserves all password content", () => {
  const decoder = new HiddenInputDecoder();
  const value = " \ufeffcafé e\u0301 李 🔐\r\n\t ";
  assert.deepEqual(decoder.feed(encode(`\u001b[200~${value}\u001b[201~`)), { done: false });
  assert.deepEqual(decoder.feed(encode("\r")), { done: true, value });
});
test("bracketed paste and multibyte characters work across every byte boundary", () => {
  const value = " María 李 👩🏽‍💻 e\u0301 \ufeff ";
  const bytes = encode(`\u001b[200~${value}\u001b[201~\r`);
  for (let split = 1; split < bytes.length; split++) {
    const decoder = new HiddenInputDecoder();
    assert.equal(decoder.feed(bytes.subarray(0, split)).done, false);
    assert.deepEqual(decoder.feed(bytes.subarray(split)), { done: true, value });
  }
  const decoder = new HiddenInputDecoder();
  for (let index = 0; index < bytes.length - 1; index++) assert.equal(decoder.feed(bytes.subarray(index, index + 1)).done, false);
  assert.deepEqual(decoder.feed(bytes.subarray(-1)), { done: true, value });
});
test("Unicode backspace removes a code point, not half a surrogate", () => {
  const decoder = new HiddenInputDecoder();
  assert.deepEqual(decoder.feed(encode("ab🔐\u007f李\b\r")), { done: true, value: "ab" });
});
test("terminal CSI, SS3, OSC and DCS sequences are excluded", () => {
  const decoder = new HiddenInputDecoder();
  const text = "a\u001b[A\u001b[1;5Db\u001bOD\u001b]52;c;discarded\u0007c\u001bPdiscarded\u001b\\d\u009b31me\r";
  const bytes = encode(text);
  for (const byte of bytes.subarray(0, -1)) assert.equal(decoder.feed(Uint8Array.of(byte)).done, false);
  assert.deepEqual(decoder.feed(bytes.subarray(-1)), { done: true, value: "abcde" });
});
test("Ctrl-C cancels without exposing collected input", () => {
  const decoder = new HiddenInputDecoder();
  assert.throws(() => decoder.feed(encode("PRIVATE_INPUT_SENTINEL\u0003")), (error: unknown) => {
    assert.ok(codeIs("input_cancelled")(error));
    assert.ok(!(error as Error).message.includes("PRIVATE_INPUT_SENTINEL"));
    return true;
  });
});
test("unsupported controls fail closed rather than silently changing input", () => {
  assert.throws(() => new HiddenInputDecoder().feed(encode("text\u0000\r")), codeIs("input_control_sequence_invalid"));
});
test("invalid UTF-8 is rejected instead of replaced", () => {
  assert.throws(() => new HiddenInputDecoder().feed(Uint8Array.of(0xff)), codeIs("input_invalid_utf8"));
});
test("EOF in a multibyte character is rejected", () => {
  const decoder = new HiddenInputDecoder();
  decoder.feed(Uint8Array.of(0xf0, 0x9f));
  assert.throws(() => decoder.finish(), codeIs("input_invalid_utf8"));
});
for (const text of ["\u001b", "\u001b[20", "\u001b[200~partial", "\u001b]unfinished"]) {
  test(`incomplete terminal sequence (${text.length} units) fails safely on EOF`, () => {
    const decoder = new HiddenInputDecoder();
    decoder.feed(encode(text));
    assert.throws(() => decoder.finish(), codeIs("input_control_sequence_invalid"));
  });
}
test("EOF without explicit submission does not accept partial input", () => {
  const decoder = new HiddenInputDecoder();
  decoder.feed(encode("partial"));
  assert.throws(() => decoder.finish(), codeIs("input_failed"));
});
test("reader safety limit rejects instead of truncating", () => {
  assert.deepEqual(new HiddenInputDecoder().feed(encode(`${"a".repeat(4096)}\r`)), { done: true, value: "a".repeat(4096) });
  assert.throws(() => new HiddenInputDecoder().feed(encode("a".repeat(4097))), codeIs("input_too_long"));
});

class FakeInput extends EventEmitter {
  isTTY = true;
  isRaw = false;
  paused = false;
  rawStates: boolean[] = [];
  failCleanup = false;
  setRawMode(value: boolean) {
    this.rawStates.push(value);
    if (!value && this.failCleanup) throw new Error("PRIVATE_TERMINAL_ERROR_SENTINEL");
    this.isRaw = value;
    return this;
  }
  resume() { return this; }
  pause() { this.paused = true; return this; }
}
function terminal() {
  const input = new FakeInput();
  const writes: string[] = [];
  const output = { isTTY: true, write: (value: string) => { writes.push(value); return true; } };
  return { input, output, writes, prompt: () => hiddenPrompt("Hidden field", input as unknown as ReadStream, output as unknown as WriteStream) };
}
function assertCleanup(input: FakeInput, writes: string[], wasRaw = false) {
  assert.equal(input.isRaw, wasRaw);
  assert.equal(input.paused, true);
  for (const event of ["data", "end", "error"]) assert.equal(input.listenerCount(event), 0);
  assert.ok(writes.join("").includes("\u001b[?2004h"));
  assert.ok(writes.join("").includes("\u001b[?2004l"));
}
test("hidden prompt never echoes and cleans up on successful input", async () => {
  const { input, writes, prompt } = terminal();
  const promise = prompt();
  input.emit("data", encode("PRIVATE_PASSWORD_SENTINEL\r"));
  assert.equal(await promise, "PRIVATE_PASSWORD_SENTINEL");
  assert.ok(!writes.join("").includes("PRIVATE_PASSWORD_SENTINEL"));
  assertCleanup(input, writes);
});
test("hidden prompt restores pre-existing raw mode", async () => {
  const { input, writes, prompt } = terminal();
  input.isRaw = true;
  const promise = prompt();
  input.emit("data", encode("text\r"));
  await promise;
  assertCleanup(input, writes, true);
});
for (const [event, data, code] of [
  ["data", encode("PRIVATE_PASSWORD_SENTINEL\u0003"), "input_cancelled"],
  ["data", Uint8Array.of(0xff), "input_invalid_utf8"],
  ["end", undefined, "input_failed"],
  ["error", new Error("PRIVATE_RAW_ERROR_SENTINEL"), "input_failed"],
] as const) {
  test(`hidden prompt cleanup on ${code}/${event}`, async () => {
    const { input, writes, prompt } = terminal();
    const promise = prompt();
    input.emit(event, data);
    await assert.rejects(promise, (error: unknown) => {
      assert.ok(codeIs(code)(error));
      assert.ok(!(error as Error).message.includes("PRIVATE_"));
      return true;
    });
    assert.ok(!writes.join("").includes("PRIVATE_"));
    assertCleanup(input, writes);
  });
}
test("terminal cleanup failure has only a fixed safe message", async () => {
  const { input, writes, prompt } = terminal();
  const promise = prompt();
  input.failCleanup = true;
  input.emit("data", encode("PRIVATE_PASSWORD_SENTINEL\r"));
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof BootstrapFailure);
    assert.equal(error.stage, "rollback_cleanup");
    assert.equal(error.code, "input_cleanup_failed");
    assert.ok(!error.message.includes("PRIVATE_"));
    return true;
  });
  assert.ok(writes.join("").includes("\u001b[?2004l"));
  assert.equal(input.listenerCount("data"), 0);
});
test("non-interactive input is refused without reading or writing", () => {
  const { input, writes, prompt } = terminal();
  input.isTTY = false;
  assert.throws(prompt, codeIs("interactive_terminal_required"));
  assert.deepEqual(writes, []);
  assert.equal(input.listenerCount("data"), 0);
});

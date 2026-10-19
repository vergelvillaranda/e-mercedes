import type { ReadStream, WriteStream } from "node:tty";
import { BootstrapFailure, type BootstrapStage } from "./bootstrap-diagnostics";

type EscapeState = "text" | "escape" | "csi" | "ss3" | "string" | "stringEscape";

export class HiddenInputDecoder {
  // Streaming, fatal decoding handles split multibyte input without replacing
  // bytes. ignoreBOM=true preserves a literal Unicode BOM, including in passwords.
  private readonly decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  private value = "";
  private state: EscapeState = "text";
  private sequence = "";
  private paste = false;
  private complete = false;

  constructor(private readonly stage: BootstrapStage = "identity_input_validation") {}

  feed(bytes: Uint8Array): { done: boolean; value?: string } {
    if (this.complete) return { done: true };
    let text: string;
    try { text = this.decoder.decode(bytes, { stream: true }); }
    catch { throw new BootstrapFailure(false, this.stage, "input_invalid_utf8"); }
    for (const character of text) {
      if (character === "\u0003") throw new BootstrapFailure(false, this.stage, "input_cancelled");
      if (this.control(character)) continue;
      if (!this.paste && (character === "\r" || character === "\n")) {
        this.complete = true;
        const value = this.value;
        this.value = "";
        return { done: true, value };
      }
      if (!this.paste && (character === "\u007f" || character === "\b")) {
        this.value = [...this.value].slice(0, -1).join("");
      } else {
        // Preserve pasted CR/LF/TAB literally; they must not submit the prompt
        // or be silently removed from a password. Other C0/C1 controls fail closed.
        const code = character.codePointAt(0)!;
        if ((code < 32 && ![9, 10, 13].includes(code)) || (code >= 127 && code <= 159)) {
          throw new BootstrapFailure(false, this.stage, "input_control_sequence_invalid");
        }
        if (this.value.length + character.length > 4096) {
          throw new BootstrapFailure(false, this.stage, "input_too_long");
        }
        this.value += character;
      }
    }
    return { done: false };
  }

  finish() {
    try { this.decoder.decode(); }
    catch { throw new BootstrapFailure(false, this.stage, "input_invalid_utf8"); }
    if (this.state !== "text" || this.paste) {
      throw new BootstrapFailure(false, this.stage, "input_control_sequence_invalid");
    }
    throw new BootstrapFailure(false, this.stage, "input_failed");
  }

  dispose() { this.value = ""; this.sequence = ""; }

  private control(character: string): boolean {
    if (this.state === "string") {
      if (character === "\u0007" || character === "\u009c") this.state = "text";
      else if (character === "\u001b") this.state = "stringEscape";
      return true;
    }
    if (this.state === "stringEscape") {
      this.state = character === "\\" ? "text" : "string";
      return true;
    }
    if (this.state === "escape") {
      if (character === "[") { this.state = "csi"; this.sequence = ""; }
      else if (character === "O") this.state = "ss3";
      else if (["]", "P", "^", "_"].includes(character)) this.state = "string";
      else if (/^[ -/]$/.test(character)) return true; // ESC intermediates
      else if (/^[0-~]$/.test(character)) this.state = "text";
      else throw new BootstrapFailure(false, this.stage, "input_control_sequence_invalid");
      return true;
    }
    if (this.state === "csi") {
      if (/^[@-~]$/.test(character)) {
        if (this.sequence === "200" && character === "~") this.paste = true;
        if (this.sequence === "201" && character === "~") this.paste = false;
        this.state = "text";
        this.sequence = "";
      } else if (/^[ -?]$/.test(character) && this.sequence.length < 32) this.sequence += character;
      else throw new BootstrapFailure(false, this.stage, "input_control_sequence_invalid");
      return true;
    }
    if (this.state === "ss3") {
      if (!/^[@-~]$/.test(character)) throw new BootstrapFailure(false, this.stage, "input_control_sequence_invalid");
      this.state = "text";
      return true;
    }
    if (character === "\u001b") { this.state = "escape"; return true; }
    if (character === "\u009b") { this.state = "csi"; this.sequence = ""; return true; }
    if (["\u009d", "\u0090", "\u009e", "\u009f"].includes(character)) { this.state = "string"; return true; }
    return false;
  }
}

// No readline history, echo, mask characters, argument input, files or env secrets.
export function hiddenPrompt(
  label: string, input: ReadStream, output: WriteStream,
  stage: BootstrapStage = "identity_input_validation",
): Promise<string> {
  if (!input.isTTY || !output.isTTY) throw new BootstrapFailure(false, stage, "interactive_terminal_required");
  const reader = new HiddenInputDecoder(stage);
  const wasRaw = input.isRaw;
  return new Promise((resolve, reject) => {
    let settled = false;
    function settle(value?: string, failure?: unknown) {
      if (settled) return;
      settled = true;
      input.off("data", onData);
      input.off("end", onEnd);
      input.off("error", onError);
      reader.dispose();
      let cleanupFailed = false;
      // Attempt every cleanup even if one step fails; never reflect raw errors.
      try { input.pause(); } catch { cleanupFailed = true; }
      try { input.setRawMode(wasRaw); } catch { cleanupFailed = true; }
      try { output.write("\u001b[?2004l\n"); } catch { cleanupFailed = true; }
      if (cleanupFailed) reject(new BootstrapFailure(false, "rollback_cleanup", "input_cleanup_failed"));
      else if (failure) reject(failure instanceof BootstrapFailure ? failure : new BootstrapFailure(false, stage, "input_failed"));
      else resolve(value!);
    }
    function onData(chunk: Buffer | string) {
      try {
        const result = reader.feed(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk);
        if (result.done) settle(result.value);
      } catch (error) { settle(undefined, error); }
    }
    function onEnd() {
      try { reader.finish(); } catch (error) { settle(undefined, error); }
    }
    function onError() { settle(undefined, new BootstrapFailure(false, stage, "input_failed")); }
    try {
      output.write(`${label}: \u001b[?2004h`);
      input.setRawMode(true);
      input.on("data", onData);
      input.on("end", onEnd);
      input.on("error", onError);
      input.resume();
    } catch { settle(undefined, new BootstrapFailure(false, stage, "input_failed")); }
  });
}

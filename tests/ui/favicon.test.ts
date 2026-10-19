import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { assertCircularIco, assertCircularPng, decodeIcoFrames } from "./favicon-assertions";

const sharp: typeof import("sharp").default = createRequire(import.meta.url)("sharp");
for (const size of [16, 32, 48]) test(`${size}px standalone PNG has circular alpha and matches its ICO frame`, async () => {
  const png = readFileSync(`public/icons/peso-${size}.png`);
  await assertCircularPng(png, size);
  const frame = decodeIcoFrames(readFileSync("src/app/favicon.ico")).find(frame => frame.size === size)!;
  assert.deepEqual(await sharp(png).raw().toBuffer(), frame.rgba);
});
test("source-resolution circular mask retains all non-background artwork without distortion", async () => {
  const source = await sharp("public/peso_logo.jpeg").extract({ left: 411, top: 0, width: 909, height: 909 }).raw().toBuffer({ resolveWithObject: true });
  for (let y = 0; y < 909; y++) for (let x = 0; x < 909; x++) {
    const i = (y * 909 + x) * source.info.channels;
    if (Math.min(source.data[i], source.data[i + 1], source.data[i + 2]) < 220) {
      assert.ok(Math.hypot(x + 0.5 - 454.5, y + 0.5 - 454.5) < 451, "mask must not clip the supplied seal");
    }
  }
  const mask = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="909" height="909"><circle cx="454.5" cy="454.5" r="453" fill="white"/></svg>');
  const circular = await sharp("public/peso_logo.jpeg").extract({ left: 411, top: 0, width: 909, height: 909 }).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  for (const [size, file] of [[64, "src/app/icon.png"], [180, "src/app/apple-icon.png"]] as const) {
    const outputMask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size * 453 / 909}" fill="white"/></svg>`);
    const expected = await sharp(circular).resize(size, size).composite([{ input: outputMask, blend: "dest-in" }]).png().toBuffer();
    assert.deepEqual(readFileSync(file), expected);
    await assertCircularPng(expected, size);
  }
});
test("canonical App Router ICO is complete and no competing public favicon is introduced", async () => {
  await assertCircularIco(readFileSync("src/app/favicon.ico"));
  assert.equal(existsSync("public/favicon.ico"), false);
});

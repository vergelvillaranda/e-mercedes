import assert from "node:assert/strict";
import { createRequire } from "node:module";

const sharp: typeof import("sharp").default = createRequire(import.meta.url)("sharp");

/** Decode actual file/HTTP bytes, not CSS-based circular appearance. */
export async function assertCircularPng(bytes: Buffer, size: number) {
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.format, "png");
  assert.equal(metadata.width, size); assert.equal(metadata.height, size);
  assert.equal(metadata.hasAlpha, true);
  const { data, info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.channels, 4);
  const alpha = (x: number, y: number) => data[(y * size + x) * 4 + 3];
  for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]]) assert.equal(alpha(x, y), 0);
  assert.equal(alpha(Math.floor(size / 2), Math.floor(size / 2)), 255);
  assert.ok(data.some((value, index) => index % 4 === 3 && value > 0 && value < 255), "anti-aliased edge required");
  // Transparent silhouette across the entire exterior, not just four pixels.
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) > size / 2 + 1) assert.equal(alpha(x, y), 0);
  }
}

export function decodeIcoFrames(bytes: Buffer) {
  assert.equal(bytes.readUInt16LE(0), 0); assert.equal(bytes.readUInt16LE(2), 1);
  const sizes = [16, 32, 48, 64];
  assert.equal(bytes.readUInt16LE(4), sizes.length);
  let expectedOffset = 6 + sizes.length * 16;
  const frames: { size: number; rgba: Buffer }[] = [];
  for (const [index, size] of sizes.entries()) {
    const entry = 6 + index * 16;
    assert.equal(bytes[entry], size); assert.equal(bytes[entry + 1], size);
    assert.equal(bytes.readUInt16LE(entry + 4), 1); assert.equal(bytes.readUInt16LE(entry + 6), 32);
    const length = bytes.readUInt32LE(entry + 8), offset = bytes.readUInt32LE(entry + 12);
    assert.equal(offset, expectedOffset); assert.ok(length > 0 && offset + length <= bytes.length);
    const bitmap = bytes.subarray(offset, offset + length), maskStride = Math.ceil(size / 32) * 4;
    assert.equal(length, 40 + size * size * 4 + maskStride * size);
    assert.equal(bitmap.readUInt32LE(0), 40); assert.equal(bitmap.readInt32LE(4), size);
    assert.equal(bitmap.readInt32LE(8), size * 2); assert.equal(bitmap.readUInt16LE(12), 1);
    assert.equal(bitmap.readUInt16LE(14), 32); assert.equal(bitmap.readUInt32LE(16), 0);
    const rgba = Buffer.alloc(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const output = (y * size + x) * 4, input = 40 + ((size - 1 - y) * size + x) * 4;
      rgba[output] = bitmap[input + 2]; rgba[output + 1] = bitmap[input + 1];
      rgba[output + 2] = bitmap[input]; rgba[output + 3] = bitmap[input + 3];
      const mask = bitmap[40 + size * size * 4 + (size - 1 - y) * maskStride + (x >> 3)] & (0x80 >> (x % 8));
      assert.equal(Boolean(mask), rgba[output + 3] === 0, "ICO AND mask must agree with alpha transparency");
    }
    frames.push({ size, rgba });
    expectedOffset += length;
  }
  assert.equal(expectedOffset, bytes.length);
  return frames;
}

export async function assertCircularIco(bytes: Buffer) {
  for (const { size, rgba } of decodeIcoFrames(bytes)) {
    await assertCircularPng(await sharp(rgba, { raw: { width: size, height: size, channels: 4 } }).png().toBuffer(), size);
  }
}

// Deterministic format conversion of the supplied logo, not a replacement design.
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";
if (process.argv.slice(2).some(arg => arg !== "--icons-only")) throw new Error("UNKNOWN_BRANDING_OPTION");
const source = "public/peso_logo.jpeg";
const metadata = await sharp(source).metadata();
if (metadata.width !== 1731 || metadata.height !== 909) throw new Error("REVIEW_PESO_LOGO_CROP");
// Remove horizontal white margins only; retain the complete supplied seal.
const square = () => sharp(source).extract({ left: 411, top: 0, width: 909, height: 909 });
if (!process.argv.includes("--icons-only")) await square().resize(256, 256).png().toFile("public/peso-mark.png");
// Mask the white area outside the seal at source resolution before downsampling.
// The artwork's outer rim is within radius 440; radius 453 leaves it untouched.
// This is an alpha mask only, not a redraw or a replacement background.
const mask = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="909" height="909"><circle cx="454.5" cy="454.5" r="453" fill="white"/></svg>');
const circular = await square().ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
// Re-mask at the output size so Lanczos resampling cannot leave an alpha halo.
const png = size => sharp(circular).resize(size, size).composite([{
  input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size * 453 / 909}" fill="white"/></svg>`),
  blend: "dest-in",
}]).png().toBuffer();
writeFileSync("src/app/icon.png", await png(64));
writeFileSync("src/app/apple-icon.png", await png(180));
mkdirSync("public/icons", { recursive: true });
for (const size of [16, 32, 48]) writeFileSync(`public/icons/peso-${size}.png`, await png(size));
// Classic 32-bit DIB frames plus an AND transparency mask are more broadly
// compatible than small PNG-compressed ICO frames (including browser decoders).
const sizes = [16, 32, 48, 64], images = await Promise.all(sizes.map(async size => {
  const rgba = await sharp(await png(size)).raw().toBuffer();
  const maskStride = Math.ceil(size / 32) * 4;
  const bitmap = Buffer.alloc(40 + size * size * 4 + maskStride * size);
  bitmap.writeUInt32LE(40, 0); bitmap.writeInt32LE(size, 4); bitmap.writeInt32LE(size * 2, 8);
  bitmap.writeUInt16LE(1, 12); bitmap.writeUInt16LE(32, 14);
  bitmap.writeUInt32LE(bitmap.length - 40, 20);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const input = (y * size + x) * 4, output = 40 + ((size - 1 - y) * size + x) * 4;
    bitmap[output] = rgba[input + 2]; bitmap[output + 1] = rgba[input + 1];
    bitmap[output + 2] = rgba[input]; bitmap[output + 3] = rgba[input + 3];
    if (rgba[input + 3] === 0) bitmap[40 + size * size * 4 + (size - 1 - y) * maskStride + (x >> 3)] |= 0x80 >> (x % 8);
  }
  return bitmap;
}));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
for (const [index, size] of sizes.entries()) {
  const entry = 6 + index * 16;
  header[entry] = size; header[entry + 1] = size;
  header.writeUInt16LE(1, entry + 4); header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(images[index].length, entry + 8); header.writeUInt32LE(offset, entry + 12);
  offset += images[index].length;
}
writeFileSync("src/app/favicon.ico", Buffer.concat([header, ...images]));
console.log("Circular transparent PESO icons derived; original JPEG unchanged.");

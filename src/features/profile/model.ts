import { z } from "zod";

// Provisional UI limit, not an office name/eligibility policy. The existing
// profiles.full_name constraint already requires a nonempty value.
export const PROFILE_EDIT = z.strictObject({
  fullName: z.string().trim().min(1, "Enter a display name.").max(200, "Use 200 characters or fewer.")
    .refine(value => !/[\p{Cc}\p{Cf}]/u.test(value), "Remove control or invisible formatting characters."),
});
export const PROFILE_PREVIEW = z.strictObject({ source: z.literal("synthetic"), fullName: z.string().min(1).max(200) });
export type OwnProfileSummary = {
  fullName: string; username: string; roleName: string; programs: readonly string[];
  accountStatus: "ACTIVE"; allPrograms: boolean;
};
export const FICTIONAL_PROFILE_NAME = "Fictional Profile Operator";
export const PHOTO_LIMITS = { bytes: 2 * 1024 * 1024, minDimension: 64, maxDimension: 2048 } as const;
export const PHOTO_MIME_TYPES = ["image/png", "image/jpeg"] as const;

/** Client-side inspection is a preview boundary, never storage authorization.
 * A future upload MUST repeat byte/decoder validation in a trusted service,
 * strip metadata/re-encode and use an approved private object policy. */
export function inspectPhoto(bytes: Uint8Array, mime: string) {
  const fail = (): never => { throw new Error("PHOTO_PREVIEW_INVALID"); };
  if (!PHOTO_MIME_TYPES.some(type => type === mime) || !bytes.length || bytes.length > PHOTO_LIMITS.bytes) return fail();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0, height = 0;
  if (mime === "image/png") {
    if (bytes.length < 33 || ![137,80,78,71,13,10,26,10].every((value, i) => bytes[i] === value) ||
      view.getUint32(8) !== 13 || String.fromCharCode(...bytes.subarray(12,16)) !== "IHDR") return fail();
    width = view.getUint32(16); height = view.getUint32(20);
  } else {
    if (bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216) return fail();
    let at = 2;
    while (at + 3 < bytes.length) {
      if (bytes[at++] !== 255) return fail();
      while (bytes[at] === 255) at++;
      const marker = bytes[at++];
      if (marker === 217 || marker === 218 || at + 2 > bytes.length) break;
      const length = view.getUint16(at);
      if (length < 2 || at + length > bytes.length) return fail();
      if ([192,193,194].includes(marker)) {
        if (length < 8) return fail();
        height = view.getUint16(at + 3); width = view.getUint16(at + 5); break;
      }
      at += length;
    }
  }
  if ([width,height].some(value => value < PHOTO_LIMITS.minDimension || value > PHOTO_LIMITS.maxDimension)) return fail();
  return { width, height, filename: mime === "image/png" ? "profile-preview.png" : "profile-preview.jpg" };
}

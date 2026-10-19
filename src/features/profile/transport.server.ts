import "server-only";
import { AccessError } from "@/lib/auth/policy";
import type { AuthorizationContext } from "@/lib/auth/types";
import { assertOwnActiveProfile, previewProfileEdit } from "./service.server";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, Origin", "X-Content-Type-Options": "nosniff" };
const failure = (status: number) => Response.json({ error: status === 400 ? "Profile preview input is invalid." : status === 503 ? "Profile preview is temporarily unavailable." : "Profile preview access is unavailable." }, { status, headers });
/** No persistence endpoint exists. Origin/Host checks follow existing Search
 * and Reports conventions, including Next's loopback URL normalization. */
export async function handleProfilePreview(request: Request, getContext: () => Promise<AuthorizationContext>) {
  try {
    const origin = request.headers.get("origin"), host = request.headers.get("host"), url = new URL(request.url);
    if (request.method !== "POST" || !origin || !host || request.headers.get("sec-fetch-site") === "cross-site") return failure(403);
    try { const parsed = new URL(origin); if (!["http:","https:"].includes(parsed.protocol) || parsed.origin !== origin || parsed.host !== host.toLowerCase() || parsed.protocol !== url.protocol) return failure(403); }
    catch { return failure(403); }
    const context = await getContext(); assertOwnActiveProfile(context);
    if (url.search || request.headers.get("content-type")?.split(";",1)[0].trim().toLowerCase() !== "application/json") return failure(400);
    const reader = request.body?.getReader(); if (!reader) return failure(400);
    const chunks: Uint8Array[] = []; let size = 0;
    try { while (true) { const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength; if (size > 2048) { await reader.cancel(); return failure(400); } chunks.push(value);
    } } finally { reader.releaseLock(); }
    let input: unknown;
    try { const bytes = new Uint8Array(size); let at = 0; for (const chunk of chunks) { bytes.set(chunk,at); at += chunk.length; }
      input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { return failure(400); }
    const preview = previewProfileEdit(context,input);
    return preview ? Response.json(preview, { headers }) : failure(400);
  } catch (error) { return failure(error instanceof AccessError ? error.reason === "unauthenticated" ? 401 : error.reason === "unavailable" ? 503 : 403 : 503); }
}

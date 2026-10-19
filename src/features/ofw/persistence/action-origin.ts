import "server-only";
import { headers } from "next/headers";
import { OfwPersistenceError } from "./errors";

/** Defense in depth in addition to Next's POST/Origin action protection. */
export async function requireOfwActionOrigin() {
  const incoming = await headers(), origin = incoming.get("origin"), host = incoming.get("host");
  if (!origin || !host || incoming.get("sec-fetch-site") === "cross-site") throw new OfwPersistenceError("denied");
  try {
    const parsed = new URL(origin);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin || parsed.host !== host.toLowerCase()) throw new Error();
  } catch { throw new OfwPersistenceError("denied"); }
}

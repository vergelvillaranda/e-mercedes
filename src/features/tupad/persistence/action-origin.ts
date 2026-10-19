import "server-only";
import { headers } from "next/headers";
import { TupadPersistenceError } from "./errors";

/** Defense in depth alongside Next's action POST/Origin checks. Fail closed on
 * absent/malformed Origin and cross-site fetch metadata. No wildcard origins,
 * forwarded-host trust or environment-driven bypass. A future reverse proxy
 * needing different external/Host authorities requires reviewed configuration.
 */
export async function requireTupadActionOrigin() {
  const incoming = await headers();
  const origin = incoming.get("origin"), host = incoming.get("host");
  if (!origin || !host || incoming.get("sec-fetch-site") === "cross-site") throw new TupadPersistenceError("denied");
  try {
    const parsed = new URL(origin);
    if (!["http:","https:"].includes(parsed.protocol) || parsed.origin !== origin || parsed.host !== host.toLowerCase()) throw new Error();
  } catch { throw new TupadPersistenceError("denied"); }
}

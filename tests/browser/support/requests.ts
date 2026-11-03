import type { Request } from "@playwright/test";

/** Deferred local code is allowed; data and external requests remain checked. */
export function isFixtureScriptChunk(request: Request) {
  const url = new URL(request.url());
  return request.method() === "GET" && request.resourceType() === "script"
    && url.origin === "http://127.0.0.1:4318"
    && /^\/__r03\/chunks\/\d+\.[a-f0-9]+\.js$/.test(url.pathname);
}

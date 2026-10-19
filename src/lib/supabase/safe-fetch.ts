// Never pass URL-bearing transport exceptions/causes to SDK diagnostics.
export const safeAuthFetch: typeof fetch = async (input, init) => {
  try { return await fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(15_000) }); }
  catch { throw new Error("Authentication network request failed."); }
};

// Reviewed codes for the current password/user/refresh/logout flows. Unknown
// provider strings are untrusted, even when supplied in a field named "code".
const safeCodes = new Set([
  "bad_json", "bad_jwt", "no_authorization", "invalid_credentials",
  "email_not_confirmed", "phone_not_confirmed", "user_banned", "user_not_found",
  "session_not_found", "session_expired", "refresh_token_not_found",
  "refresh_token_already_used", "over_request_rate_limit", "request_timeout",
  "unexpected_failure", "validation_failed", "weak_password",
]);
const weakReasons = new Set(["length", "characters", "pwned"]);
const maxErrorBytes = 16_384;

async function readErrorBody(response: Response): Promise<Record<string, unknown>> {
  const reader = response.body?.getReader();
  if (!reader) return {};
  try {
    const decoder = new TextDecoder();
    let bytes = 0;
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxErrorBytes) {
        void reader.cancel().catch(() => {});
        return {};
      }
      text += decoder.decode(value, { stream: true });
    }
    const data: unknown = JSON.parse(text + decoder.decode());
    return data !== null && typeof data === "object" && !Array.isArray(data)
      ? data as Record<string, unknown> : {};
  } catch {
    // Parsing/stream errors may contain snippets of the provider's response.
    return {};
  } finally { reader.releaseLock(); }
}

function diagnosticCategory(status: number, code: unknown) {
  if (status === 429) return "AUTH_PROVIDER_RATE_LIMITED";
  if (status >= 500) return "AUTH_PROVIDER_UNAVAILABLE";
  if (typeof code === "string" && /^(session_|refresh_token_)/.test(code)) return "AUTH_SESSION_REJECTED";
  return "AUTH_PROVIDER_REQUEST_REJECTED";
}

// Supported Supabase custom-fetch boundary: constrain normalization to this
// project's Auth API. Successful session bodies and unrelated services pass
// through untouched. No console interception or third-party source changes.
export function createSafeAuthFetch(projectUrl: string): typeof fetch {
  const projectOrigin = new URL(projectUrl).origin;
  return async (input, init) => {
    const requestUrl = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const response = await safeAuthFetch(input, init);
    if (requestUrl.origin !== projectOrigin || !requestUrl.pathname.startsWith("/auth/v1/") || response.ok || response.status === 0) return response;

    const data = await readErrorBody(response);
    const code = typeof data.code === "string" && safeCodes.has(data.code) ? data.code : undefined;
    const legacyCode = typeof data.error_code === "string" && safeCodes.has(data.error_code) ? data.error_code : undefined;
    const weak = data.weak_password;
    const reasons = weak && typeof weak === "object" && "reasons" in weak && Array.isArray(weak.reasons)
      ? [...new Set(weak.reasons.filter((reason): reason is string => typeof reason === "string" && weakReasons.has(reason)))] : [];
    const headers = new Headers({ "Content-Type": "application/json" });
    const version = response.headers.get("x-supabase-api-version");
    if (version && /^\d{4}-\d{2}-\d{2}$/.test(version)) headers.set("x-supabase-api-version", version);
    const retry = response.headers.get("retry-after");
    // Preserve bounded numeric retry metadata, never arbitrary header text.
    if (retry && /^\d{1,5}$/.test(retry) && Number(retry) <= 86_400) headers.set("retry-after", retry);
    const body = JSON.stringify({
      message: diagnosticCategory(response.status, code ?? legacyCode), code, error_code: legacyCode,
      ...(reasons.length ? { weak_password: { reasons } } : {}),
    });
    // 304 cannot carry a response body. Its empty status text is safe as well.
    return new Response(response.status === 304 ? null : body, { status: response.status, headers });
  };
}

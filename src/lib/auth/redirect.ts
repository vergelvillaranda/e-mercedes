import { protectedRoutes } from "./routes";

export function safeRedirect(value: unknown): string {
  // Exact registered paths only: no query strings, fragments, encoded separators,
  // backslashes, dot segments, scheme-relative paths or future arbitrary routes.
  return typeof value === "string" && Object.hasOwn(protectedRoutes, value) ? value : "/dashboard";
}

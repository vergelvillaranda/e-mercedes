export const AUTH_COOKIE_NAME = "e-peso-auth";
export const authCookieOptions = {
  name: AUTH_COOKIE_NAME,
  path: "/",
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  // Official SSR browser client needs cookie access. No custom token storage.
  httpOnly: false,
};
export function isAuthCookie(name: string) {
  return name === AUTH_COOKIE_NAME || name.startsWith(`${AUTH_COOKIE_NAME}.`) ||
    name === `${AUTH_COOKIE_NAME}-code-verifier` || name.startsWith(`${AUTH_COOKIE_NAME}-code-verifier.`);
}

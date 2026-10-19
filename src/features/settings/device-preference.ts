export const DARK_PREFERENCE = "(prefers-color-scheme: dark)";
export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
export type DeviceQuery = typeof DARK_PREFERENCE | typeof REDUCED_MOTION;
export type DevicePreference = "yes" | "no" | "unavailable";
type MediaReader = (query: string) => Pick<MediaQueryList, "matches" | "addEventListener" | "removeEventListener">;

function browserMedia(): MediaReader | undefined {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia.bind(window) : undefined;
}
/** Read-only device observation. Never writes theme classes, cookies, browser
 * storage, identities or authorization flags. SSR has an explicit unknown state. */
export function readDevicePreference(query: DeviceQuery, media: MediaReader | undefined = browserMedia()): DevicePreference {
  if (!media) return "unavailable";
  try { return media(query).matches ? "yes" : "no"; } catch { return "unavailable"; }
}
export function subscribeDevicePreference(query: DeviceQuery, listener: () => void, media: MediaReader | undefined = browserMedia()) {
  if (!media) return () => {};
  try {
    const match = media(query); match.addEventListener("change", listener);
    return () => { try { match.removeEventListener("change", listener); } catch { /* Unsupported browser cleanup only. */ } };
  } catch { return () => {}; }
}

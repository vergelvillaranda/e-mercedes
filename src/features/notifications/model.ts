import { z } from "zod";

export const NOTIFICATION_DESTINATIONS = {
  TUPAD: { href: "/programs/tupad", label: "TUPAD" },
  SPES: { href: "/programs/spes", label: "SPES" },
  LIVELIHOOD: { href: "/programs/livelihood", label: "Livelihood" },
  OFW: { href: "/programs/ofw", label: "OFW Assistance" },
  TESDA: { href: "/programs/tesda", label: "TESDA" },
  JOB_SEEKERS: { href: "/job-seekers", label: "Job Seekers" },
  JOB_REFERRALS: { href: "/job-referrals", label: "Job Referrals" },
  CDSP: { href: "/cdsp", label: "CDSP" }, GIP: { href: "/gip", label: "GIP" },
  ARTA: { href: "/arta", label: "ARTA" }, CALENDAR: { href: "/calendar", label: "Calendar" },
} as const;
export const NOTIFICATION_PAYLOAD = z.object({
  id: z.string().regex(/^demo-activity-[a-z_]+$/),
  module: z.enum(Object.keys(NOTIFICATION_DESTINATIONS) as [keyof typeof NOTIFICATION_DESTINATIONS, ...Array<keyof typeof NOTIFICATION_DESTINATIONS>]),
  event: z.enum(["created", "updated", "status_changed"]),
  occurredAt: z.iso.datetime(), unread: z.boolean(), source: z.literal("synthetic"),
}).strict();
export type DemoNotification = z.infer<typeof NOTIFICATION_PAYLOAD>;
const actions = { created: "Record created", updated: "Record updated", status_changed: "Recorded status changed" } as const;
/** Descriptions/destinations come from a closed vocabulary, never record fields,
 * arbitrary URLs, actor identifiers or client-supplied prose. No record IDs. */
export function notificationPresentation(item: DemoNotification) {
  const destination = NOTIFICATION_DESTINATIONS[item.module];
  return { title: actions[item.event], description: `${destination.label} · Fictional demonstration activity`,
    actor: "Fictional staff member", href: destination.href, moduleLabel: destination.label };
}
export function notificationAge(timestamp: string, reference: string) {
  const minutes = Math.max(0, Math.floor((Date.parse(reference) - Date.parse(timestamp)) / 60000));
  return minutes < 1 ? "Just now" : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.floor(minutes / 60)} hr ago` : `${Math.floor(minutes / 1440)} days ago`;
}
export const FUTURE_NOTIFICATION_BOUNDARY = Object.freeze({
  recipients: "Authorize server-side using verified ACTIVE identity, actual module grants and assignments before serializing payloads or counts",
  delivery: "Generate only after committed audited mutations using a reliable outbox/delivery mechanism; deduplicate by committed event/submission identity",
  navigation: "Recheck current access on destination; read-state is recipient-owned, not supplied actor authority",
  persistence: "Not implemented; no subscriptions, triggers, notification tables or live delivery",
});

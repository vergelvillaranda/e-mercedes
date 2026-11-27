import { z } from "zod";
import { normalizeRecordSearch } from "@/lib/records/search";

/** Static navigation metadata, NOT permissions or a list of accessible data. */
export const SEARCH_MODULES = [
  { program: "TUPAD", label: "TUPAD", href: "/programs/tupad" },
  { program: "SPES", label: "SPES", href: "/programs/spes" },
  { program: "LIVELIHOOD", label: "Livelihood", href: "/programs/livelihood" },
  { program: "OFW", label: "OFW Assistance", href: "/programs/ofw" },
  { program: "TESDA", label: "TESDA Training", href: "/programs/tesda" },
  { program: "JOB_SEEKERS", label: "Job Seekers", href: "/job-seekers" },
  { program: "JOB_REFERRALS", label: "Job Referrals", href: "/job-referrals" },
  { program: "CDSP", label: "CDSP", href: "/cdsp" },
  { program: "GIP", label: "GIP", href: "/gip" },
  { program: "ARTA", label: "ARTA Compliance", href: "/arta" },
] as const;
export type SearchModule = typeof SEARCH_MODULES[number];
export const normalizeSearchQuery = (query: string) => normalizeRecordSearch(query).replace(/\s+/gu, " ");
export const SEARCH_INPUT = z.strictObject({
  query: z.string().max(200).refine(value => !/[\u0000-\u001f\u007f]/.test(value)).transform(normalizeSearchQuery).pipe(z.string().max(200)),
  module: z.enum(["all", ...SEARCH_MODULES.map(item=>item.program)]).default("all"),
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]).default(10),
});
export type SearchInput = z.output<typeof SEARCH_INPUT>;
export type SearchResult = Readonly<{ key: string; module: SearchModule["program"]; label: string; href: string; title: string; summary: string; status: string }>;
export type SearchPage = Readonly<{ source: "synthetic" | "mixed" | "verified"; state: "idle" | "ready"; results: readonly SearchResult[]; total: number; page: number; pageSize: number }>;

const text = (max: number) => z.string().max(max).refine(value => !/[\u0000-\u001f\u007f]/.test(value));
/** Fail closed on malformed transport and noncanonical navigation. */
export const SEARCH_RESPONSE = z.strictObject({ source: z.enum(["synthetic","mixed","verified"]), state: z.enum(["idle", "ready"]),
  results: z.array(z.strictObject({ key: text(80), module: z.enum(SEARCH_MODULES.map(item=>item.program)), label: text(40), href: text(80), title: text(160), summary: text(240), status: text(60) })
    .refine(row => SEARCH_MODULES.some(module => module.program === row.module && module.label === row.label && module.href === row.href))).max(50),
  total: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), page: z.number().int().min(1).max(10000), pageSize: z.union([z.literal(10),z.literal(20),z.literal(50)]),
}).refine(value => value.results.length <= value.pageSize && value.results.length <= value.total && new Set(value.results.map(row => row.key)).size === value.results.length);

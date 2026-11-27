import {
  BookOpenCheck,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileBarChart,
  GraduationCap,
  Handshake,
  LayoutDashboard,
  Plane,
  ScrollText,
  Search,
  Send,
  Settings,
  Users,
  UserSearch,
  type LucideIcon,
} from "lucide-react";
import type { PermissionKey } from "@/db/catalog";

export type NavigationItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
  // Navigation is UX only; server policy also checks program assignments.
  requiredPermission?: PermissionKey;
  children?: readonly NavigationItem[];
};

export type NavigationGroup = {
  label: string;
  items: readonly NavigationItem[];
};

export const navigationGroups: readonly NavigationGroup[] = [
  {
    label: "Main",
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
        description: "Office overview and workspace.",
        requiredPermission: "dashboard.view",
      },
      {
        label: "Global Search",
        href: "/search",
        icon: Search,
        description: "Find information across the workspace.",
        requiredPermission: "search.use",
      },
      {
        label: "Calendar",
        href: "/calendar",
        icon: CalendarDays,
        description: "Office activities and scheduled work.",
        requiredPermission: "calendar.view",
      },
    ],
  },
  {
    label: "Programs",
    items: [
      {label:"Child Labor",href:"/programs/child-labor",icon:Users,description:"Restricted child protection records.",requiredPermission:"dashboard.view"},
      {label:"Job Fairs",href:"/programs/job-fairs",icon:Handshake,description:"Historical Job Fair applicant entries.",requiredPermission:"job_fairs.view"},
      {
        label: "TUPAD",
        href: "/programs/tupad",
        icon: ClipboardList,
        description: "TUPAD applicant and beneficiary records.",
        requiredPermission: "tupad.view",
        children: [
          { label: "Beneficiaries", href: "/programs/tupad/beneficiaries", icon: Users, description: "TUPAD beneficiary local previews.", requiredPermission: "tupad.view" },
          { label: "Applicants", href: "/programs/tupad/applicants", icon: UserSearch, description: "TUPAD Didn't Work applicant local previews.", requiredPermission: "tupad.view" },
        ],
      },
      {
        label: "SPES",
        href: "/programs/spes",
        icon: GraduationCap,
        description: "Special Program for Employment of Students records.",
        requiredPermission: "spes.view",
      },
      {
        label: "Livelihood",
        href: "/programs/livelihood",
        icon: BriefcaseBusiness,
        description: "Livelihood assistance program records.",
        requiredPermission: "livelihood.view",
      },
      {
        label: "OFW Assistance",
        href: "/programs/ofw",
        icon: Plane,
        description: "Overseas Filipino worker assistance records.",
        requiredPermission: "ofw.view",
      },
      {
        label: "TESDA Training",
        href: "/programs/tesda",
        icon: BookOpenCheck,
        description: "Training participation and referral records.",
        requiredPermission: "tesda.view",
      },
    ],
  },
  {
    label: "Employment",
    items: [
      {
        label: "Job Seekers",
        href: "/job-seekers",
        icon: UserSearch,
        description: "Job seeker registration records.",
        requiredPermission: "job_seekers.view",
      },
      {
        label: "Job Referrals",
        href: "/job-referrals",
        icon: Send,
        description: "Employment referrals and placement records.",
        requiredPermission: "job_referrals.view",
      },
    ],
  },
  {
    label: "Other Programs",
    items: [
      {
        label: "CDSP",
        href: "/cdsp",
        icon: Handshake,
        description: "CDSP program records.",
        requiredPermission: "cdsp.view",
      },
      {
        label: "GIP",
        href: "/gip",
        icon: Building2,
        description: "Government Internship Program records.",
        requiredPermission: "gip.view",
      },
      {
        label: "ARTA Compliance",
        href: "/arta",
        icon: ClipboardCheck,
        description: "ARTA compliance information.",
        requiredPermission: "arta.view",
      },
    ],
  },
  {
    label: "Reporting",
    items: [
      {
        label: "Reports",
        href: "/reports",
        icon: FileBarChart,
        description: "Program and office reporting.",
        requiredPermission: "reports.view",
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        label: "Users",
        href: "/administration/users",
        icon: Users,
        description: "Workspace user administration.",
        requiredPermission: "users.view",
      },
      {
        label: "Audit Logs",
        href: "/administration/audit-logs",
        icon: ScrollText,
        description: "History of changes and administrative activity.",
        requiredPermission: "audit.view",
      },
      {
        label: "Settings",
        href: "/administration/settings",
        icon: Settings,
        description: "Workspace configuration and preferences.",
        requiredPermission: "settings.view",
      },
    ],
  },
];

export function isRouteActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function flattenItems(items: readonly NavigationItem[]): NavigationItem[] {
  return items.flatMap((item) => [item, ...flattenItems(item.children ?? [])]);
}

export const navigationItems = navigationGroups.flatMap((group) =>
  flattenItems(group.items),
);

export function getNavigationContext(pathname: string) {
  const item = navigationItems
    .filter((candidate) => isRouteActive(pathname, candidate.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  if (!item) return undefined;
  const group = navigationGroups.find((candidate) =>
    flattenItems(candidate.items).includes(item),
  );
  return item && group ? { item, group } : undefined;
}

export type BreadcrumbEntry = { label: string; href?: string };

export function getRouteBreadcrumbs(pathname: string): BreadcrumbEntry[] {
  if (pathname === "/profile") return [{ label: "My Profile" }];
  const context = getNavigationContext(pathname);
  if (!context) return [{ label: "Workspace" }];
  const { item, group } = context;
  const entries: BreadcrumbEntry[] =
    group.label === "Main" || group.label === "Reporting"
      ? []
      : [{ label: group.label }];
  entries.push({
    label: item.label,
    href: pathname === item.href ? undefined : item.href,
  });
  // Unknown future detail segments are never rendered as raw IDs/URL slugs.
  if (pathname !== item.href) entries.push({ label: "Record" });
  return entries;
}

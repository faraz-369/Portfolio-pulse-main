import {
  BarChart3,
  Building2,
  ClipboardCheck,
  FileText,
  History,
  LayoutDashboard,
  ListChecks,
  Settings,
  Upload,
  type LucideIcon,
} from "lucide-react";

import type { Role } from "./api/types";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

const ALL: Role[] = ["admin", "analyst", "company_submitter", "viewer"];
const STAFF: Role[] = ["admin", "analyst"];
const READERS: Role[] = ["admin", "analyst", "viewer"];

/**
 * Visibility only. Every route re-checks the role server-side and the API
 * enforces it independently; hiding a link is never the control.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    label: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ALL },
    ],
  },
  {
    label: "Portfolio",
    items: [
      { href: "/companies", label: "Companies", icon: Building2, roles: READERS },
      { href: "/reports", label: "Reports", icon: FileText, roles: ALL },
    ],
  },
  {
    label: "Workflow",
    items: [
      { href: "/upload", label: "Upload", icon: Upload, roles: STAFF.concat("company_submitter") },
      { href: "/review", label: "Review", icon: ClipboardCheck, roles: STAFF },
    ],
  },
  {
    label: "Insight",
    items: [
      { href: "/analytics", label: "Analytics", icon: BarChart3, roles: READERS },
      { href: "/activity", label: "Activity", icon: History, roles: STAFF },
    ],
  },
  {
    label: "Workspace",
    items: [
      { href: "/reporting", label: "Reporting setup", icon: ListChecks, roles: ["admin"] },
      { href: "/settings/account", label: "Settings", icon: Settings, roles: ALL },
    ],
  },
];

export function navForRole(role: Role): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => item.roles.includes(role)),
  })).filter((section) => section.items.length > 0);
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Administrator",
  analyst: "Analyst",
  company_submitter: "Company submitter",
  viewer: "Viewer",
};

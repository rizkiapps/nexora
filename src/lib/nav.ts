import type { DictKey } from "@/lib/i18n";
import type { Resource } from "@/lib/permissions";

export type NavItem = {
  key: string;
  href: string;
  label: DictKey;
  icon: string; // lucide icon name, resolved in the client sidebar
  resource: Resource; // needs <resource>:view to be shown
  phase: number; // phase in which the page is built; > CURRENT_PHASE shows a "coming" state
  num?: string; // module number 01..12
};

/** Highest phase that has been built and tested. Pages of later phases show an honest "coming in Phase N" state. */
export const CURRENT_PHASE = 6;

export const MODULES: NavItem[] = [
  { key: "m01", num: "01", href: "/", label: "nav.m01", icon: "LayoutDashboard", resource: "dashboard", phase: 3 },
  { key: "m02", num: "02", href: "/sales", label: "nav.m02", icon: "Receipt", resource: "sales", phase: 2 },
  { key: "m03", num: "03", href: "/kpi", label: "nav.m03", icon: "Gauge", resource: "kpi", phase: 3 },
  { key: "m04", num: "04", href: "/lfl", label: "nav.m04", icon: "GitCompareArrows", resource: "lfl", phase: 3 },
  { key: "m05", num: "05", href: "/categories", label: "nav.m05", icon: "Shapes", resource: "category", phase: 1 },
  { key: "m06", num: "06", href: "/products", label: "nav.m06", icon: "Package", resource: "product", phase: 1 },
  { key: "m07", num: "07", href: "/staff-performance", label: "nav.m07", icon: "Trophy", resource: "staff_performance", phase: 3 },
  { key: "m08", num: "08", href: "/people", label: "nav.m08", icon: "GraduationCap", resource: "people_development", phase: 4 },
  { key: "m09", num: "09", href: "/discipline", label: "nav.m09", icon: "CalendarClock", resource: "discipline", phase: 4 },
  { key: "m10", num: "10", href: "/operations", label: "nav.m10", icon: "ClipboardCheck", resource: "operations", phase: 4 },
  { key: "m11", num: "11", href: "/inventory", label: "nav.m11", icon: "Boxes", resource: "inventory", phase: 4 },
  { key: "m12", num: "12", href: "/reports", label: "nav.m12", icon: "FileBarChart", resource: "reports", phase: 5 },
  { key: "m13", num: "13", href: "/customers", label: "nav.m13", icon: "UserSearch", resource: "customer", phase: 6 },
  { key: "m14", num: "14", href: "/visual-merchandising", label: "nav.m14", icon: "LayoutTemplate", resource: "visual_merchandising", phase: 6 },
];

export const ADMIN: NavItem[] = [
  { key: "stores", href: "/stores", label: "nav.stores", icon: "Store", resource: "store", phase: 1 },
  { key: "staff", href: "/staff", label: "nav.staff", icon: "Users", resource: "staff", phase: 1 },
  { key: "users", href: "/users", label: "nav.users", icon: "ShieldCheck", resource: "user", phase: 1 },
  { key: "notifications", href: "/notifications", label: "nav.notifications", icon: "Bell", resource: "notification", phase: 3 },
  { key: "settings", href: "/settings", label: "nav.settings", icon: "Settings", resource: "settings", phase: 1 },
  { key: "audit", href: "/audit", label: "nav.audit", icon: "History", resource: "audit", phase: 1 },
  { key: "about", href: "/about-samsonite", label: "nav.aboutSamsonite", icon: "BookOpen", resource: "knowledge", phase: 6 },
];

export const ALL_NAV = [...MODULES, ...ADMIN];

export function findNav(href: string) {
  return ALL_NAV.find((n) => n.href === href);
}

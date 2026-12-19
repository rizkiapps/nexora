import type { DictKey } from "@/lib/i18n";
import type { Resource } from "@/lib/permissions";

export type NavItem = {
  key: string;
  href: string;
  label: DictKey;
  icon: string; // lucide icon name, resolved in the client sidebar
  resource: Resource; // needs <resource>:view to be shown
  phase: number; // phase in which the page is built; > CURRENT_PHASE shows a "coming" state
  num?: string; // module number 01..05
};

/** Highest phase that has been built and tested. Pages of later phases show an honest "coming in Phase N" state. */
export const CURRENT_PHASE = 6;

export const MODULES: NavItem[] = [
  { key: "m01", num: "01", href: "/", label: "nav.m01", icon: "LayoutDashboard", resource: "dashboard", phase: 3 },
  { key: "m02", num: "02", href: "/sales", label: "nav.m02", icon: "Receipt", resource: "sales", phase: 2 },
  { key: "m03", num: "03", href: "/kpi", label: "nav.m03", icon: "Gauge", resource: "kpi", phase: 3 },
  { key: "m05", num: "04", href: "/categories", label: "nav.m05", icon: "Shapes", resource: "category", phase: 1 },
  { key: "m06", num: "05", href: "/products", label: "nav.m06", icon: "Package", resource: "product", phase: 1 },
];

export const ADMIN: NavItem[] = [
  { key: "stores", href: "/stores", label: "nav.stores", icon: "Store", resource: "store", phase: 1 },
  { key: "staff", href: "/staff", label: "nav.staff", icon: "Users", resource: "staff", phase: 1 },
  { key: "users", href: "/users", label: "nav.users", icon: "ShieldCheck", resource: "user", phase: 1 },
  { key: "settings", href: "/settings", label: "nav.settings", icon: "Settings", resource: "settings", phase: 1 },
];

export const ALL_NAV = [...MODULES, ...ADMIN];

export function findNav(href: string) {
  return ALL_NAV.find((n) => n.href === href);
}

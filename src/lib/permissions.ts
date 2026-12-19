// Central permission catalogue for NEXORA.
// Each permission is resource:action. Roles get a default matrix which is
// seeded into role_permissions; Super Admin can change it later in the DB.

export const ACTIONS = ["view", "create", "edit", "delete", "approve", "export"] as const;
export type Action = (typeof ACTIONS)[number];

export const RESOURCES = [
  "dashboard",
  "sales",
  "kpi",
  "lfl",
  "category",
  "product",
  "staff_performance",
  "people_development",
  "discipline",
  "operations",
  "inventory",
  "reports",
  "customer",
  "store",
  "staff",
  "user",
  "notification",
  "settings",
  "audit",
  "target",
  "traffic",
  "visual_merchandising", // display guidelines (approve = publish/review) and store photos (create)
  "knowledge", // About Samsonite / brand knowledge
] as const;
export type Resource = (typeof RESOURCES)[number];

export type PermissionCode = `${Resource}:${Action}`;

export const ROLE_CODES = [
  "SUPER_ADMIN",
  "MANAGEMENT",
  "AREA_MANAGER",
  "STORE_MANAGER",
  "SUPERVISOR",
  "STAFF",
] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

/** Which stores a role sees: every store, the stores of its region(s), or only assigned stores. */
export type StoreScope = "ALL" | "REGION" | "ASSIGNED";

export const ROLE_META: Record<RoleCode, { level: number; scope: StoreScope; nameId: string; nameEn: string }> = {
  SUPER_ADMIN: { level: 100, scope: "ALL", nameId: "Super Admin", nameEn: "Super Admin" },
  MANAGEMENT: { level: 90, scope: "ALL", nameId: "Manajemen", nameEn: "Management" },
  AREA_MANAGER: { level: 70, scope: "REGION", nameId: "Area Manager", nameEn: "Area Manager" },
  STORE_MANAGER: { level: 50, scope: "ASSIGNED", nameId: "Store Manager", nameEn: "Store Manager" },
  SUPERVISOR: { level: 40, scope: "ASSIGNED", nameId: "Supervisor", nameEn: "Supervisor" },
  STAFF: { level: 10, scope: "ASSIGNED", nameId: "Staf", nameEn: "Staff" },
};

const all = (r: Resource): PermissionCode[] => ACTIONS.map((a) => `${r}:${a}` as PermissionCode);
const some = (r: Resource, ...a: Action[]): PermissionCode[] => a.map((x) => `${r}:${x}` as PermissionCode);

const ANALYTICS: Resource[] = ["dashboard", "kpi", "lfl", "category", "product", "staff_performance", "customer"];

export const DEFAULT_ROLE_PERMISSIONS: Record<RoleCode, PermissionCode[]> = {
  SUPER_ADMIN: RESOURCES.flatMap(all),
  MANAGEMENT: [
    ...RESOURCES.filter((r) => r !== "audit" && r !== "user").flatMap(all),
    ...some("user", "view", "create", "edit"),
    ...some("audit", "view", "export"),
  ],
  AREA_MANAGER: [
    ...ANALYTICS.flatMap((r) => some(r, "view", "export")),
    ...["sales", "people_development", "discipline", "operations", "inventory", "target", "traffic"].flatMap((r) =>
      some(r as Resource, "view", "create", "edit", "approve", "export"),
    ),
    ...some("reports", "view", "export"),
    ...some("store", "view", "create", "edit"),
    ...some("staff", "view", "create", "edit"),
    ...some("product", "create", "edit"),
    ...some("category", "create", "edit"),
    ...some("notification", "view"),
    ...some("audit", "view"),
    ...some("visual_merchandising", "view", "create", "edit", "approve", "export"),
    ...some("knowledge", "view", "export"),
  ],
  STORE_MANAGER: [
    ...ANALYTICS.flatMap((r) => some(r, "view", "export")),
    ...["sales", "people_development", "discipline", "operations", "inventory", "traffic"].flatMap((r) =>
      some(r as Resource, "view", "create", "edit", "approve", "export"),
    ),
    ...some("target", "view", "create", "edit"),
    ...some("reports", "view", "export"),
    ...some("store", "view", "create", "edit"),
    ...some("staff", "view", "create", "edit"),
    ...some("product", "create", "edit"),
    ...some("notification", "view"),
    ...some("visual_merchandising", "view", "create", "edit", "export"),
    ...some("knowledge", "view", "export"),
  ],
  SUPERVISOR: [
    ...ANALYTICS.flatMap((r) => some(r, "view")),
    ...["sales", "people_development", "discipline", "operations", "inventory", "traffic"].flatMap((r) =>
      some(r as Resource, "view", "create", "edit"),
    ),
    ...some("operations", "approve"),
    ...some("target", "view"),
    ...some("reports", "view", "export"),
    ...some("store", "view", "create"),
    ...some("staff", "view", "create", "edit"),
    ...some("notification", "view"),
    ...some("visual_merchandising", "view", "create"),
    ...some("knowledge", "view", "export"),
  ],
  STAFF: [
    ...some("dashboard", "view"),
    ...some("sales", "view", "create"),
    ...some("operations", "view", "create"),
    ...some("product", "view"),
    ...some("category", "view"),
    ...some("store", "view", "create"),
    ...some("staff", "view"),
    ...some("notification", "view"),
    ...some("visual_merchandising", "view", "create"),
    ...some("knowledge", "view", "export"),
  ],
};

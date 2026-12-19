/**
 * Seed: idempotent, safe to re-run.
 *  - Always: permissions, roles + default matrix, business settings, the 6 required categories,
 *    and the first Super Admin (from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD).
 *  - When SEED_DEMO_DATA=true: DEMO stores, staff and products, all flagged is_demo
 *    and named with a "DEMO" prefix so they can never be mistaken for real data.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, StoreScope } from "../src/generated/prisma/client";
import { hashPassword, passwordProblems } from "../src/lib/auth/password";
import { ACTIONS, DEFAULT_ROLE_PERMISSIONS, RESOURCES, ROLE_CODES, ROLE_META } from "../src/lib/permissions";
import { DEFAULT_SETTINGS } from "../src/lib/settings-defaults";
import { seedDemoSales } from "./seed-demo-sales";
import { seedDemoOps, seedOpsConfig } from "./seed-ops";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const CATEGORIES = [
  { code: "TRAVEL", name: "Travel Collection" },
  { code: "BEYOND", name: "Beyond Travel" },
  { code: "BUSINESS", name: "Business" },
  { code: "LADIES", name: "Ladies" },
  { code: "ACCESSORIES", name: "Accessories Collection" },
  { code: "RED", name: "Samsonite Red" },
];

async function seedAccessControl() {
  // Permissions that exist before this run; anything created now is new in this release.
  const before = new Set((await db.permission.findMany()).map((p) => `${p.resource}:${p.action}`));
  for (const resource of RESOURCES) {
    for (const action of ACTIONS) {
      await db.permission.upsert({ where: { resource_action: { resource, action } }, update: {}, create: { resource, action } });
    }
  }
  const perms = await db.permission.findMany();
  const permId = new Map(perms.map((p) => [`${p.resource}:${p.action}`, p.id]));

  for (const code of ROLE_CODES) {
    const m = ROLE_META[code];
    const role = await db.role.upsert({
      where: { code },
      update: { nameId: m.nameId, nameEn: m.nameEn, level: m.level, scope: m.scope as StoreScope },
      create: { code, nameId: m.nameId, nameEn: m.nameEn, level: m.level, scope: m.scope as StoreScope },
    });
    // Only fill the matrix for a role that has none yet, so later edits by a Super Admin are kept.
    const existing = await db.rolePermission.count({ where: { roleId: role.id } });
    if (existing === 0) {
      const ids = [...new Set(DEFAULT_ROLE_PERMISSIONS[code])].map((c) => permId.get(c)).filter(Boolean) as string[];
      await db.rolePermission.createMany({ data: ids.map((permissionId) => ({ roleId: role.id, permissionId })) });
    } else if (before.size > 0) {
      // Existing role: grant only permissions that are new in this release (new modules),
      // so a Super Admin's edits to older permissions are never undone.
      const fresh = [...new Set(DEFAULT_ROLE_PERMISSIONS[code])].filter((c) => !before.has(c));
      const ids = fresh.map((c) => permId.get(c)).filter(Boolean) as string[];
      if (ids.length) await db.rolePermission.createMany({ data: ids.map((permissionId) => ({ roleId: role.id, permissionId })), skipDuplicates: true });
    }
  }
  console.log(`✓ ${perms.length} permissions, ${ROLE_CODES.length} roles`);
}

async function seedSettings() {
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.appSetting.upsert({ where: { key }, update: {}, create: { key, value } });
  }
  console.log(`✓ business settings`);
}

async function seedCategories() {
  for (const [i, c] of CATEGORIES.entries()) {
    await db.category.upsert({ where: { code: c.code }, update: {}, create: { ...c, sortOrder: i + 1 } });
  }
  console.log(`✓ ${CATEGORIES.length} categories`);
}

const BRANDS = [
  { code: "SAMSONITE", name: "Samsonite Original" },
  { code: "BLACK_LABEL", name: "Samsonite Black Label" },
  { code: "RED", name: "Samsonite Red" },
  { code: "AT", name: "American Tourister" },
];

async function seedBrands() {
  for (const [i, b] of BRANDS.entries()) {
    await db.brand.upsert({ where: { code: b.code }, update: {}, create: { ...b, sortOrder: i + 1 } });
  }
  console.log(`✓ ${BRANDS.length} brands`);
}

async function seedAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    // The seed also runs on every deploy; once a Super Admin exists the seed
    // variables can be removed from the host.
    const any = await db.user.count({ where: { role: { code: "SUPER_ADMIN" }, isActive: true } });
    if (any > 0) {
      console.log("• Super Admin exists; SEED_ADMIN_* not set, skipping");
      return;
    }
    throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (no Super Admin exists yet)");
  }
  if (passwordProblems(password).length) throw new Error("SEED_ADMIN_PASSWORD must be ≥10 chars with letters and numbers");
  const role = await db.role.findUniqueOrThrow({ where: { code: "SUPER_ADMIN" } });
  const exists = await db.user.findUnique({ where: { email } });
  if (exists) {
    console.log(`• Super Admin ${email} already exists (password unchanged)`);
    return;
  }
  const user = await db.user.create({
    data: { email, name: "Super Admin", passwordHash: await hashPassword(password), roleId: role.id },
  });
  await db.auditLog.create({ data: { userId: null, action: "CREATE", entity: "user", entityId: user.id, after: { email, role: "SUPER_ADMIN", via: "seed" } } });
  console.log(`✓ Super Admin ${email}`);
}

async function seedDemo() {
  const region = await db.region.upsert({ where: { name: "DEMO Region" }, update: {}, create: { name: "DEMO Region" } });

  const stores = [
    { code: "DEMO01", name: "DEMO Store Alpha", city: "Jakarta", openingDate: new Date("2022-03-01") },
    { code: "DEMO02", name: "DEMO Store Bravo", city: "Jakarta", openingDate: new Date("2023-07-15") },
    { code: "DEMO03", name: "DEMO Store Charlie", city: "Bali", openingDate: new Date("2024-01-10") },
    { code: "DEMO04", name: "DEMO Store Delta", city: "Surabaya", openingDate: new Date("2026-02-01") },
  ];
  const storeRows = [];
  for (const s of stores) {
    storeRows.push(
      await db.store.upsert({ where: { code: s.code }, update: {}, create: { ...s, regionId: region.id, isDemo: true } }),
    );
  }

  const staff = [
    ["DEMO-E001", "DEMO Andi Pratama", "Store Manager", 0],
    ["DEMO-E002", "DEMO Bella Kusuma", "Sales Associate", 0],
    ["DEMO-E003", "DEMO Citra Lestari", "Sales Associate", 0],
    ["DEMO-E004", "DEMO Dimas Saputra", "Supervisor", 1],
    ["DEMO-E005", "DEMO Eka Wulandari", "Sales Associate", 1],
    ["DEMO-E006", "DEMO Fajar Nugroho", "Sales Associate", 2],
    ["DEMO-E007", "DEMO Gita Maharani", "Supervisor", 2],
    ["DEMO-E008", "DEMO Hendra Wijaya", "Sales Associate", 3],
  ] as const;
  for (const [code, name, position, storeIdx] of staff) {
    const existing = await db.staff.findUnique({ where: { employeeCode: code } });
    if (existing) continue;
    const s = await db.staff.create({
      data: { employeeCode: code, fullName: name, position, joinDate: new Date("2024-01-01"), isDemo: true },
    });
    await db.staffStoreAssignment.create({ data: { staffId: s.id, storeId: storeRows[storeIdx].id, startDate: new Date("2024-01-01") } });
  }

  const cats = new Map((await db.category.findMany()).map((c) => [c.code, c.id]));
  const products = [
    ["DEMO-TR-001", "DEMO Spinner 55 cm", "TRAVEL", 3_450_000],
    ["DEMO-TR-002", "DEMO Spinner 69 cm", "TRAVEL", 4_250_000],
    ["DEMO-TR-003", "DEMO Spinner 75 cm", "TRAVEL", 4_950_000],
    ["DEMO-BY-001", "DEMO Daypack 15L", "BEYOND", 1_650_000],
    ["DEMO-BY-002", "DEMO Sling Bag", "BEYOND", 950_000],
    ["DEMO-BU-001", "DEMO Laptop Backpack 15.6\"", "BUSINESS", 2_350_000],
    ["DEMO-BU-002", "DEMO Briefcase Slim", "BUSINESS", 2_850_000],
    ["DEMO-LA-001", "DEMO Tote Bag", "LADIES", 1_750_000],
    ["DEMO-LA-002", "DEMO Crossbody Mini", "LADIES", 1_250_000],
    ["DEMO-AC-001", "DEMO Luggage Tag", "ACCESSORIES", 250_000],
    ["DEMO-AC-002", "DEMO Travel Pillow", "ACCESSORIES", 450_000],
    ["DEMO-AC-003", "DEMO TSA Lock", "ACCESSORIES", 350_000],
    ["DEMO-RD-001", "DEMO Red Backpack", "RED", 1_950_000],
    ["DEMO-RD-002", "DEMO Red Duffle", "RED", 2_150_000],
  ] as const;
  for (const [sku, name, cat, price] of products) {
    await db.product.upsert({
      where: { sku },
      update: {},
      create: { sku, name, categoryId: cats.get(cat)!, unitPrice: price, isDemo: true },
    });
  }
  console.log(`✓ DEMO data: ${stores.length} stores, ${staff.length} staff, ${products.length} products`);
}

async function main() {
  await seedAccessControl();
  await seedSettings();
  await seedCategories();
  await seedBrands();
  await seedAdmin();
  await seedOpsConfig(db);
  // Demo data never goes into a production deployment, whatever the variables say
  // (a stray local .env once turned it on there).
  const production = process.env.VERCEL_ENV === "production";
  if (process.env.SEED_DEMO_DATA === "true" && production) console.log("• SEED_DEMO_DATA ignored: production deployment");
  if (process.env.SEED_DEMO_DATA === "true" && !production) {
    await seedDemo();
    await seedDemoSales(db);
    await seedDemoOps(db);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());

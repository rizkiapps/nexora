"use server";

import { revalidatePath } from "next/cache";
import { isValidSku } from "@/lib/catalog-rules";
import * as z from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth/current";
import { requestIp } from "@/lib/auth/session";
import { optStr, reqStr, runAction, UserError, formObject, type ActionResult } from "@/lib/action";
import { parsePrice } from "@/lib/money";

// ───────────── Categories ─────────────

const CategorySchema = z.object({
  name: reqStr(80),
  code: optStr(30),
  description: optStr(300),
  sortOrder: z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number().int().min(0).max(9999)),
});

function codeFromName(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .toUpperCase()
    .slice(0, 30);
}

const CAT_UNIQUE = { code: ["code", "category.dupName"], name: ["name", "category.dupName"] } as Record<string, [string, string]>;

export async function createCategory(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("category", "create");
    const d = CategorySchema.parse(formObject(fd));
    const ip = await requestIp();
    const c = await db.$transaction(async (tx) => {
      const c = await tx.category.create({
        data: { name: d.name, code: (d.code ?? codeFromName(d.name)).toUpperCase(), description: d.description, sortOrder: d.sortOrder },
      });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "category", entityId: c.id, after: c, ip });
      return c;
    });
    revalidatePath("/categories");
    return { ok: true, id: c.id };
  }, CAT_UNIQUE);
}

export async function updateCategory(id: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("category", "edit");
    const d = CategorySchema.parse(formObject(fd));
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.category.findUniqueOrThrow({ where: { id } });
      const after = await tx.category.update({
        where: { id },
        data: { name: d.name, code: d.code?.toUpperCase() ?? before.code, description: d.description ?? null, sortOrder: d.sortOrder },
      });
      await audit(tx, { userId: u.id, action: "UPDATE", entity: "category", entityId: id, before, after, ip });
    });
    revalidatePath("/categories");
    revalidatePath("/products");
    return { ok: true, id };
  }, CAT_UNIQUE);
}

export async function setCategoryActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("category", "delete");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.category.findUniqueOrThrow({ where: { id } });
      const after = await tx.category.update({ where: { id }, data: { isActive: active } });
      await audit(tx, { userId: u.id, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "category", entityId: id, before, after, ip });
    });
    revalidatePath("/categories");
    return { ok: true, id };
  });
}

// ───────────── Brands ─────────────
// Managed with the category permissions (same master-data owners).

const BrandSchema = z.object({
  name: reqStr(80),
  code: optStr(30),
  sortOrder: z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number().int().min(0).max(9999)),
});
const BRAND_UNIQUE = { code: ["code", "brand.dupName"], name: ["name", "brand.dupName"] } as Record<string, [string, string]>;

export async function createBrand(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("category", "create");
    const d = BrandSchema.parse(formObject(fd));
    const ip = await requestIp();
    const b = await db.$transaction(async (tx) => {
      const b = await tx.brand.create({ data: { name: d.name, code: (d.code ?? codeFromName(d.name)).toUpperCase(), sortOrder: d.sortOrder } });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "brand", entityId: b.id, after: b, ip });
      return b;
    });
    revalidatePath("/categories");
    return { ok: true, id: b.id };
  }, BRAND_UNIQUE);
}

export async function updateBrand(id: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("category", "edit");
    const d = BrandSchema.parse(formObject(fd));
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.brand.findUniqueOrThrow({ where: { id } });
      const after = await tx.brand.update({ where: { id }, data: { name: d.name, code: d.code?.toUpperCase() ?? before.code, sortOrder: d.sortOrder } });
      await audit(tx, { userId: u.id, action: "UPDATE", entity: "brand", entityId: id, before, after, ip });
    });
    revalidatePath("/categories");
    revalidatePath("/products");
    return { ok: true, id };
  }, BRAND_UNIQUE);
}

export async function setBrandActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("category", "delete");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.brand.findUniqueOrThrow({ where: { id } });
      const after = await tx.brand.update({ where: { id }, data: { isActive: active } });
      await audit(tx, { userId: u.id, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "brand", entityId: id, before, after, ip });
    });
    revalidatePath("/categories");
    return { ok: true, id };
  });
}

// ───────────── Products ─────────────

const ProductSchema = z.object({
  sku: reqStr(40).refine(isValidSku, "product.skuFormat"),
  name: reqStr(160),
  categoryId: reqStr(40),
  brandId: optStr(40),
  description: optStr(1000),
  unitPrice: z.preprocess((v) => parsePrice(String(v ?? "")), z.number({ error: "product.priceInvalid" }).min(0, "product.priceInvalid")),
  status: z.enum(["ACTIVE", "INACTIVE", "DISCONTINUED"]).default("ACTIVE"),
});

const PROD_UNIQUE = { sku: ["sku", "product.dupSku"] } as Record<string, [string, string]>;

async function assertCategoryUsable(categoryId: string) {
  const c = await db.category.findUnique({ where: { id: categoryId } });
  if (!c || !c.isActive) throw new UserError("common.required", "categoryId");
}

export async function createProduct(_: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("product", "create");
    const d = ProductSchema.parse(formObject(fd));
    await assertCategoryUsable(d.categoryId);
    const ip = await requestIp();
    const p = await db.$transaction(async (tx) => {
      const p = await tx.product.create({ data: { ...d, sku: d.sku.toUpperCase(), brandId: d.brandId ?? null } });
      await audit(tx, { userId: u.id, action: "CREATE", entity: "product", entityId: p.id, after: p, ip });
      return p;
    });
    revalidatePath("/products");
    return { ok: true, id: p.id };
  }, PROD_UNIQUE);
}

export async function updateProduct(id: string, _: ActionResult | undefined, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const u = await assertPermission("product", "edit");
    const d = ProductSchema.parse(formObject(fd));
    const before = await db.product.findUniqueOrThrow({ where: { id } });
    if (d.categoryId !== before.categoryId) await assertCategoryUsable(d.categoryId);
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const after = await tx.product.update({
        where: { id },
        data: { ...d, sku: d.sku.toUpperCase(), description: d.description ?? null, brandId: d.brandId ?? null },
      });
      await audit(tx, { userId: u.id, action: "UPDATE", entity: "product", entityId: id, before, after, ip });
    });
    revalidatePath("/products");
    return { ok: true, id };
  }, PROD_UNIQUE);
}

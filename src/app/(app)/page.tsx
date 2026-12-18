import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { db } from "@/lib/db";
import { requirePermission, storeIdFilter } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { ComingSoon } from "@/components/ui/States";

export default async function DashboardPage() {
  await requirePermission("dashboard", "view");
  const { t, locale } = await getT();
  const storeFilter = await storeIdFilter();

  // Real counts only: the KPI dashboard itself is built in Phase 3 from transaction records.
  const [stores, staff, categories, products] = await Promise.all([
    db.store.count({ where: { isActive: true, id: storeFilter } }),
    db.staff.count({ where: { isActive: true } }),
    db.category.count({ where: { isActive: true } }),
    db.product.count({ where: { status: "ACTIVE" } }),
  ]);

  const steps = [
    { done: stores > 0, label: t("nav.stores"), count: stores, href: "/stores" },
    { done: staff > 0, label: t("nav.staff"), count: staff, href: "/staff" },
    { done: categories > 0, label: t("category.title"), count: categories, href: "/categories" },
    { done: products > 0, label: t("product.title"), count: products, href: "/products" },
  ];

  return (
    <>
      <PageHeader num="01" title={t("nav.m01")} crumbs={[{ label: t("nav.home") }]} />
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <ComingSoon title={t("soon.title", { n: 3 })} body={t("soon.body")} />
        <div className="panel p-5">
          <div className="mb-3 text-[12px] font-bold uppercase tracking-[0.1em] text-muted">
            {locale === "en" ? "Phase 1 setup" : "Persiapan Fase 1"}
          </div>
          <ul className="space-y-1">
            {steps.map((s) => (
              <li key={s.href}>
                <Link href={s.href} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-panel-2">
                  {s.done ? <CheckCircle2 size={18} className="text-pos" /> : <Circle size={18} className="text-faint" />}
                  <span className="flex-1">{s.label}</span>
                  <span className="text-[13px] font-semibold tabular-nums text-muted">{s.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

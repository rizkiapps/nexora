import { requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { findNav } from "@/lib/nav";
import { PageHeader } from "@/components/ui/PageHeader";
import { ComingSoon } from "@/components/ui/States";

/** Honest placeholder for a module whose phase hasn't been built yet. No fake numbers. */
export async function ModulePlaceholder({ href }: { href: string }) {
  const item = findNav(href)!;
  await requirePermission(item.resource, "view");
  const { t } = await getT();
  return (
    <>
      <PageHeader num={item.num} title={t(item.label)} crumbs={[{ label: t("nav.home"), href: "/" }, { label: t(item.label) }]} />
      <ComingSoon title={t("soon.title", { n: item.phase })} body={t("soon.body")} />
    </>
  );
}

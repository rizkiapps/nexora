import type { Metadata } from "next";
import { can, requireUser } from "@/lib/auth/current";
import { InstallCard } from "@/components/pwa/InstallCard";
import { getT } from "@/lib/i18n/server";
import { getSettings } from "@/lib/settings";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { Appearance } from "./Appearance";
import { BusinessForm } from "./BusinessForm";
import { About } from "./About";

export const metadata: Metadata = { title: "Settings" };

// Appearance and About are open to every signed-in user.
// Business rules need settings:view to see and settings:edit to change.
export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const user = await requireUser();
  const { t, locale } = await getT();
  const showBusiness = can(user, "settings", "view");
  const requested = (await searchParams).tab;
  const tab = requested === "about" ? "about" : requested === "business" && showBusiness ? "business" : "appearance";

  const tabs = [
    { key: "appearance", label: t("settings.appearance") },
    ...(showBusiness ? [{ key: "business", label: t("settings.business") }] : []),
    { key: "about", label: t("settings.about") },
  ];
  const crumbs = [
    { label: t("nav.home"), href: "/" },
    { label: t("nav.settings"), href: "/settings" },
    { label: tabs.find((x) => x.key === tab)!.label },
  ];

  return (
    <>
      <PageHeader title={t("settings.title")} crumbs={crumbs} />
      <Tabs base="/settings" current={tab} tabs={tabs} />
      {tab === "appearance" && (
        <section className="panel p-6">
          <h2 className="text-[15px] font-semibold">{t("settings.appearance")}</h2>
          <p className="mb-5 mt-0.5 text-[12.5px] text-muted">{t("settings.appearanceHint")}</p>
          <Appearance theme={user.theme} locale={user.locale} wallpaper={user.wallpaper} hasCustom={user.hasCustomWallpaper} />
        </section>
      )}
      {tab === "appearance" && <InstallCard />}
      {tab === "business" && (
        <section className="panel p-6">
          <h2 className="text-[15px] font-semibold">{t("settings.business")}</h2>
          <p className="mb-5 mt-0.5 text-[12.5px] text-muted">{t("settings.businessHint")}</p>
          <BusinessForm values={await getSettings()} readOnly={!can(user, "settings", "edit")} />
        </section>
      )}
      {tab === "about" && (
        <div className="mx-auto max-w-3xl">
          <About t={t} locale={locale} />
        </div>
      )}
    </>
  );
}

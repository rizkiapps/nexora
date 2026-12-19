import { requireUser, can } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { ADMIN, CURRENT_PHASE, MODULES, type NavItem } from "@/lib/nav";
import { Sidebar, type SidebarGroup } from "@/components/shell/Sidebar";
import { UserMenu } from "@/components/shell/UserMenu";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { I18nProvider } from "@/lib/i18n/client";
import { Toaster } from "@/components/ui/Toaster";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { t, locale } = await getT();

  const toItems = (items: NavItem[]) =>
    items
      .filter((n) => can(user, n.resource, "view"))
      .map((n) => ({
        href: n.href,
        label: t(n.label),
        icon: n.icon,
        num: n.num,
        soon: n.phase > CURRENT_PHASE ? t("nav.phase", { n: n.phase }) : undefined,
      }));

  const groups: SidebarGroup[] = [
    // No heading above the modules (Executive Dashboard starts the menu).
    { title: "", items: toItems(MODULES) },
    { title: t("nav.groupAdmin"), items: toItems(ADMIN) },
  ].filter((g) => g.items.length > 0);

  const wallStyle =
    user.wallpaper === "custom" && user.hasCustomWallpaper
      ? { backgroundImage: `url(/api/me/wallpaper)` }
      : undefined;
  const wallClass = user.wallpaper === "custom" ? "" : `wall-${user.wallpaper}`;

  return (
    <>
      <div className={`wallpaper ${wallClass}`} style={wallStyle} aria-hidden />
      <Sidebar groups={groups} menuLabel={t("nav.menu")} tagline={t("app.tagline")} />
      <div className="lg:pl-[272px] min-h-screen flex flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-end gap-2 px-4 lg:px-8">
          <ThemeToggle
            current={user.theme}
            labels={{ LIGHT: t("settings.themeLIGHT"), DARK: t("settings.themeDARK"), SYSTEM: t("settings.themeSYSTEM") }}
          />
          <UserMenu
            name={user.name}
            email={user.email}
            role={locale === "en" ? user.roleNameEn : user.roleNameId}
            labels={{ settings: t("nav.settings"), logout: t("auth.logout"), signedInAs: t("auth.signedInAs") }}
          />
        </header>
        <main className="flex-1 px-4 pb-10 lg:px-8">
          <I18nProvider locale={locale}>{children}</I18nProvider>
          <Toaster />
        </main>
      </div>
    </>
  );
}

export function ShellSkeleton() {
  return (
    <>
      <div className="wallpaper wall-aurora" aria-hidden />
      <div className="lg:pl-[272px] p-8 space-y-4">
        <div className="skeleton h-8 w-64" />
        <div className="skeleton h-40 w-full" />
      </div>
    </>
  );
}

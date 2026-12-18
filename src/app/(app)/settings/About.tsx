import { LogoMark } from "@/components/shell/Logo";
import { APP_INFO, appVersion } from "@/lib/app-info";
import { fmtDate, type T } from "@/lib/i18n";

/** Settings → About NEXORA. Read-only: identity comes from code, version from the build. */
export function About({ t, locale }: { t: T; locale: "id" | "en" }) {
  const v = appVersion();
  return (
    <section className="glass overflow-hidden rounded-[22px]">
      <div className="relative px-8 pb-8 pt-10 text-center">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(60%_100%_at_50%_0%,rgb(47_99_232/0.35),transparent)]" aria-hidden />
        <div className="relative mx-auto w-fit">
          <LogoMark size={72} />
        </div>
        <h2 className="relative mt-4 font-[family-name:var(--font-display)] text-[34px] font-bold tracking-[0.24em]">{APP_INFO.name}</h2>
        <p className="relative mt-1 text-[13.5px] text-muted">{APP_INFO.fullName}</p>
        <div className="gold-rule relative mx-auto mt-4 !w-16" />
        <p className="relative mt-4 font-[family-name:var(--font-display)] text-[16px] italic text-gold">“{APP_INFO.tagline}”</p>
        <p className="relative mx-auto mt-5 max-w-xl text-[13.5px] leading-relaxed text-muted">{t("about.description")}</p>
      </div>

      <div className="grid border-t border-line sm:grid-cols-3">
        <div className="border-line p-5 text-center sm:border-r">
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-faint">{t("about.createdBy")}</div>
          <div className="mt-1.5 text-[15px] font-semibold">{APP_INFO.creator}</div>
        </div>
        <div className="border-t border-line p-5 text-center sm:border-r sm:border-t-0">
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-faint">{t("about.version")}</div>
          <div className="mt-1.5 font-mono text-[15px] font-semibold">
            v{v.version}
            {v.commit && <span className="ml-1.5 text-[12px] font-normal text-muted">({v.commit})</span>}
          </div>
          {v.builtAt && (
            <div className="mt-0.5 text-[11.5px] text-faint">
              {t("about.built")} {fmtDate(locale, v.builtAt, true)}
            </div>
          )}
        </div>
        <div className="border-t border-line p-5 text-center sm:border-t-0">
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-faint">{t("about.modules")}</div>
          <div className="mt-1.5 text-[15px] font-semibold">12</div>
        </div>
      </div>

      <div className="border-t border-line bg-panel-2/60 px-6 py-4 text-center text-[12px] text-muted">
        Copyright © {APP_INFO.copyrightYear} {APP_INFO.creator}. All Rights Reserved.
      </div>
    </section>
  );
}

"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, CheckCircle2, Share } from "lucide-react";
import { useT } from "@/lib/i18n/client";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const standalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
const subscribe = (cb: () => void) => {
  const m = window.matchMedia("(display-mode: standalone)");
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const isIOS = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);

/** Settings card: install NEXORA as an app (button where the browser supports it, steps for iPhone/iPad). */
export function InstallCard() {
  const { t } = useT();
  const installed = useSyncExternalStore(subscribe, standalone, () => false);
  const ios = useSyncExternalStore(() => () => {}, isIOS, () => false);
  const [prompt, setPrompt] = useState<BIPEvent | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BIPEvent);
    };
    const onInstalled = () => setDone(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") setDone(true);
    setPrompt(null);
  };

  return (
    <section className="panel mt-5 p-6">
      <h2 className="text-[15px] font-semibold">{t("pwa.title")}</h2>
      <p className="mb-4 mt-0.5 text-[12.5px] text-muted">{t("pwa.hint")}</p>
      {installed || done ? (
        <p className="flex items-center gap-2 text-[13px] text-pos">
          <CheckCircle2 size={16} aria-hidden /> {t("pwa.installed")}
        </p>
      ) : prompt ? (
        <button type="button" className="btn btn-primary" onClick={install}>
          <Download size={16} aria-hidden /> {t("pwa.install")}
        </button>
      ) : ios ? (
        <p className="flex flex-wrap items-center gap-1.5 text-[13px]">
          {t("pwa.iosBefore")} <Share size={15} aria-label="Share" /> {t("pwa.iosAfter")}
        </p>
      ) : (
        <p className="text-[13px] text-muted">{t("pwa.manual")}</p>
      )}
      <p className="mt-4 text-[11.5px] text-faint">{t("pwa.privacy")}</p>
    </section>
  );
}

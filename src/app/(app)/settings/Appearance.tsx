"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ImagePlus, Monitor, Moon, Sun } from "lucide-react";
import { setLocale, setTheme, setWallpaperPreset, uploadWallpaper } from "@/app/actions/preferences";
import { applyThemeAttr } from "@/components/shell/ThemeToggle";
import { toast } from "@/components/ui/Toaster";
import { useT } from "@/lib/i18n/client";
import { WALLPAPER_PRESETS, MAX_WALLPAPER_BYTES } from "@/lib/wallpapers";

type Mode = "LIGHT" | "DARK" | "SYSTEM";

/** Resize in the browser to ≤1920px wide, JPEG ~0.82, so uploads stay small. */
async function resizeImage(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1920 / bmp.width, 1200 / bmp.height);
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  for (const q of [0.82, 0.7, 0.55]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if ((url.length - url.indexOf(",") - 1) * 0.75 <= MAX_WALLPAPER_BYTES) return url;
  }
  throw new Error("tooBig");
}

export function Appearance({ theme, locale, wallpaper, hasCustom }: { theme: Mode; locale: "id" | "en"; wallpaper: string; hasCustom: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<Mode>(theme);
  const [wall, setWall] = useState(wallpaper);
  const [customVer, setCustomVer] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const saved = () => {
    toast(t("common.saved"));
    router.refresh();
  };

  const modes: { key: Mode; icon: typeof Sun; label: string }[] = [
    { key: "LIGHT", icon: Sun, label: t("settings.themeLIGHT") },
    { key: "DARK", icon: Moon, label: t("settings.themeDARK") },
    { key: "SYSTEM", icon: Monitor, label: t("settings.themeSYSTEM") },
  ];

  return (
    <div className="space-y-6">
      <section>
        <div className="label">{t("settings.theme")}</div>
        <div className="grid max-w-md grid-cols-3 gap-2">
          {modes.map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={mode === key}
              disabled={pending}
              onClick={() => {
                setMode(key);
                applyThemeAttr(key);
                start(async () => {
                  await setTheme(key);
                  saved();
                });
              }}
              className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-[12.5px] font-semibold transition ${
                mode === key ? "border-sapphire bg-[color-mix(in_srgb,var(--sapphire)_10%,transparent)] text-fg" : "border-line text-muted hover:bg-panel-2"
              }`}
            >
              <Icon size={20} />
              {label}
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className="label">{t("settings.language")}</div>
        <div className="inline-flex rounded-xl border border-line p-1">
          {(["id", "en"] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={locale === l}
              disabled={pending}
              onClick={() =>
                start(async () => {
                  await setLocale(l);
                  saved();
                })
              }
              className={`rounded-lg px-4 py-1.5 text-[13px] font-semibold ${locale === l ? "bg-panel-2 text-fg shadow-sm" : "text-muted"}`}
            >
              {l === "id" ? "Bahasa Indonesia" : "English"}
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className="label">{t("settings.wallpaper")}</div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
          {WALLPAPER_PRESETS.map((key) => (
            <button
              key={key}
              type="button"
              disabled={pending}
              aria-pressed={wall === key}
              onClick={() => {
                setWall(key);
                start(async () => {
                  const r = await setWallpaperPreset(key);
                  if (r.ok) saved();
                });
              }}
              className={`group overflow-hidden rounded-xl border-2 text-left ${wall === key ? "border-gold" : "border-transparent hover:border-line-strong"}`}
            >
              <div className={`wall-${key} relative h-20 bg-cover`} style={key === "plain" ? { background: "var(--bg)" } : undefined}>
                {wall === key && (
                  <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-gold text-[#1d1505]">
                    <Check size={13} />
                  </span>
                )}
              </div>
              <div className="bg-panel px-2 py-1.5 text-[11.5px] font-semibold">{t(`wall.${key}`)}</div>
            </button>
          ))}
          <button
            type="button"
            disabled={pending}
            onClick={() => fileRef.current?.click()}
            aria-pressed={wall === "custom"}
            className={`overflow-hidden rounded-xl border-2 text-left ${wall === "custom" ? "border-gold" : "border-dashed border-line-strong hover:border-sapphire"}`}
          >
            <div
              className="grid h-20 place-items-center bg-panel-2 bg-cover bg-center text-muted"
              style={hasCustom || customVer ? { backgroundImage: `url(/api/me/wallpaper?v=${customVer})` } : undefined}
            >
              {!(hasCustom || customVer) && <ImagePlus size={22} />}
            </div>
            <div className="bg-panel px-2 py-1.5 text-[11.5px] font-semibold">{t("settings.wallpaperCustom")}</div>
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            start(async () => {
              try {
                const url = await resizeImage(file);
                const r = await uploadWallpaper(url);
                if (!r.ok) throw new Error(r.error);
                setWall("custom");
                setCustomVer(Date.now());
                saved();
              } catch {
                toast(t("settings.wallpaperTooBig"), "error");
              }
            });
          }}
        />
        <p className="hint">
          {t("settings.wallpaperUpload")} — {t("settings.wallpaperUploadHint")}
        </p>
      </section>
    </div>
  );
}

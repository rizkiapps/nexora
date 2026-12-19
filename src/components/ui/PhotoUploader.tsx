"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, ImagePlus } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/components/ui/Toaster";
import { compressImage } from "@/lib/image-compress";

type Result = { ok: true } | { ok: false; error?: string; fieldErrors?: Record<string, string> };

/**
 * Pick or take photos (and optionally PDFs), compress images on the device, then send
 * them one by one to a Server Function. `extra` adds form fields (e.g. which record).
 */
export function PhotoUploader({
  action,
  extra,
  accept = "image/jpeg,image/png,image/webp",
  multiple = true,
  label,
  children,
}: {
  action: (fd: FormData) => Promise<Result>;
  extra?: Record<string, string>;
  accept?: string;
  multiple?: boolean;
  label?: string;
  children?: React.ReactNode;
}) {
  const { t } = useT();
  const router = useRouter();
  const pick = useRef<HTMLInputElement>(null);
  const shoot = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [progress, setProgress] = useState("");

  const send = (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files];
    start(async () => {
      let done = 0;
      for (const f of list) {
        setProgress(`${done + 1}/${list.length}`);
        const fd = new FormData();
        fd.set("file", await compressImage(f));
        for (const [k, v] of Object.entries(extra ?? {})) fd.set(k, v);
        const r = await action(fd);
        if (!r.ok) {
          toast(t((r.error ?? Object.values(r.fieldErrors ?? {})[0] ?? "common.error") as never), "error");
          break;
        }
        done++;
      }
      setProgress("");
      if (pick.current) pick.current.value = "";
      if (shoot.current) shoot.current.value = "";
      if (done) {
        toast(t("photo.uploaded", { n: done }));
        router.refresh();
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      <input ref={pick} type="file" accept={accept} multiple={multiple} className="hidden" onChange={(e) => send(e.target.files)} />
      <input ref={shoot} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => send(e.target.files)} />
      <button type="button" className="btn" onClick={() => pick.current?.click()} disabled={pending}>
        <ImagePlus size={15} /> {pending ? t("photo.uploading", { p: progress }) : (label ?? t("photo.choose"))}
      </button>
      <button type="button" className="btn btn-ghost sm:hidden" onClick={() => shoot.current?.click()} disabled={pending} aria-label={t("photo.camera")}>
        <Camera size={15} /> {t("photo.camera")}
      </button>
    </div>
  );
}

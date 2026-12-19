"use client";

import { useState } from "react";
import { Download, FileText, X } from "lucide-react";
import { useT } from "@/lib/i18n/client";

export type GalleryItem = { id: string; filename: string; mime: string; caption?: string };

/** Thumbnails of photos/PDFs with a full-size viewer and download. */
export function AttachmentGallery({ items, empty, cols = "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" }: { items: GalleryItem[]; empty?: string; cols?: string }) {
  const { t } = useT();
  const [open, setOpen] = useState<GalleryItem | null>(null);
  if (items.length === 0) return empty ? <p className="py-4 text-center text-[13px] text-muted">{empty}</p> : null;
  return (
    <>
      <ul className={`grid gap-3 ${cols}`}>
        {items.map((p) => (
          <li key={p.id} className="overflow-hidden rounded-xl border border-line bg-panel-2">
            <button type="button" className="block w-full" onClick={() => setOpen(p)} aria-label={p.filename}>
              {p.mime.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/attachments/${p.id}`} alt={p.caption ?? p.filename} loading="lazy" className="aspect-[4/3] w-full object-cover" />
              ) : (
                <span className="grid aspect-[4/3] w-full place-items-center gap-1 text-muted">
                  <FileText size={30} aria-hidden />
                  <span className="px-2 text-center text-[11px]">{p.filename}</span>
                </span>
              )}
            </button>
            <div className="flex items-center justify-between gap-1 px-2.5 py-1.5 text-[11.5px]">
              <span className="truncate text-muted">{p.caption ?? p.filename}</span>
              <a href={`/api/attachments/${p.id}?download=1`} className="shrink-0 text-sapphire" aria-label={`${t("photo.download")} ${p.filename}`}>
                <Download size={14} />
              </a>
            </div>
          </li>
        ))}
      </ul>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          <div className="max-h-full w-full max-w-4xl overflow-auto rounded-2xl bg-panel p-3" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="truncate text-[13px] font-semibold">{open.caption ?? open.filename}</span>
              <div className="flex shrink-0 gap-1.5">
                <a className="btn btn-sm" href={`/api/attachments/${open.id}?download=1`}>
                  <Download size={14} /> {t("photo.download")}
                </a>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(null)} aria-label={t("common.cancel")}>
                  <X size={14} />
                </button>
              </div>
            </div>
            {open.mime.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/attachments/${open.id}`} alt={open.caption ?? open.filename} className="mx-auto max-h-[78vh] w-auto rounded-lg" />
            ) : (
              <iframe src={`/api/attachments/${open.id}`} title={open.filename} className="h-[78vh] w-full rounded-lg" />
            )}
          </div>
        </div>
      )}
    </>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, FileText, Trash2, X } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/components/ui/Toaster";
import { PhotoUploader } from "@/components/ui/PhotoUploader";
import { addPeoplePhoto, deletePeoplePhoto } from "@/app/actions/people";

export type PhotoItem = { id: string; filename: string; mime: string; label: string; date: string };

/** Documentation gallery for one staff member: upload (linked to a session or general), view, download, remove. */
export function PeoplePhotos({
  staffId,
  items,
  links,
  canAdd,
  canDelete,
}: {
  staffId: string;
  items: PhotoItem[];
  links: { value: string; label: string }[];
  canAdd: boolean;
  canDelete: boolean;
}) {
  const { t } = useT();
  const router = useRouter();
  const [link, setLink] = useState("");
  const [open, setOpen] = useState<PhotoItem | null>(null);
  const [pending, start] = useTransition();

  const remove = (p: PhotoItem) =>
    start(async () => {
      if (!window.confirm(t("photo.confirmDelete"))) return;
      const r = await deletePeoplePhoto(staffId, p.id);
      if (r.ok) {
        toast(t("common.saved"));
        setOpen(null);
        router.refresh();
      } else toast(t((r.error ?? "common.error") as never), "error");
    });

  return (
    <div>
      {canAdd && (
        <PhotoUploader action={addPeoplePhoto.bind(null, staffId)} extra={{ link }} accept="image/jpeg,image/png,image/webp,application/pdf">
          <select className="input w-auto max-w-full" value={link} onChange={(e) => setLink(e.target.value)} aria-label={t("photo.linkTo")}>
            <option value="">{t("photo.general")}</option>
            {links.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </PhotoUploader>
      )}
      {items.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-muted">{t("photo.none")}</p>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((p) => (
            <li key={p.id} className="overflow-hidden rounded-xl border border-line bg-panel-2">
              <button type="button" className="block w-full" onClick={() => setOpen(p)} aria-label={p.filename}>
                {p.mime.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/attachments/${p.id}`} alt={p.label} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                ) : (
                  <span className="grid aspect-[4/3] w-full place-items-center text-muted">
                    <FileText size={32} aria-hidden />
                  </span>
                )}
              </button>
              <div className="px-2.5 py-2 text-[11.5px]">
                <div className="truncate font-semibold">{p.label}</div>
                <div className="text-muted">{p.date}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          <div className="max-h-full w-full max-w-3xl overflow-auto rounded-2xl bg-panel p-3" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold">{open.label}</div>
                <div className="text-[11.5px] text-muted">
                  {open.filename} · {open.date}
                </div>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <a className="btn btn-sm" href={`/api/attachments/${open.id}?download=1`}>
                  <Download size={14} /> {t("photo.download")}
                </a>
                {canDelete && (
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => remove(open)} disabled={pending}>
                    <Trash2 size={14} />
                  </button>
                )}
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(null)} aria-label={t("common.cancel")}>
                  <X size={14} />
                </button>
              </div>
            </div>
            {open.mime.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/attachments/${open.id}`} alt={open.label} className="mx-auto max-h-[75vh] w-auto rounded-lg" />
            ) : (
              <iframe src={`/api/attachments/${open.id}`} title={open.filename} className="h-[75vh] w-full rounded-lg" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

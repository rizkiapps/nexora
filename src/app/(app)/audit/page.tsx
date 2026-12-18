import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/i18n";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/States";
import { UrlSelect } from "@/components/ui/SearchBox";

export const metadata: Metadata = { title: "Audit Trail" };

const PAGE = 50;
const ENTITIES = ["auth", "user", "store", "staff", "category", "product", "transaction", "traffic", "target", "settings"];
const ACTIONS = ["CREATE", "UPDATE", "DELETE", "ACTIVATE", "DEACTIVATE", "TRANSFER", "VOID", "APPROVE", "LOGIN", "LOGIN_FAILED", "LOGOUT", "SETTINGS", "EXPORT"];
const ACTION_BADGE: Record<string, string> = {
  CREATE: "badge-pos",
  UPDATE: "badge-gold",
  TRANSFER: "badge-gold",
  DEACTIVATE: "badge-neg",
  VOID: "badge-neg",
  LOGIN_FAILED: "badge-neg",
  ACTIVATE: "badge-pos",
  EXPORT: "badge-gold",
};

const HIDDEN = new Set(["updatedAt", "createdAt", "passwordHash", "wallpaperData"]);

/** Fields whose value differs between before and after (top level only). */
function diff(before: unknown, after: unknown) {
  const b = (before ?? {}) as Record<string, unknown>;
  const a = (after ?? {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => !HIDDEN.has(k));
  return keys
    .filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]))
    .map((k) => ({ k, b: b[k], a: a[k] }));
}

const show = (v: unknown) => (v === undefined || v === null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  await requirePermission("audit", "view");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const entity = typeof sp.entity === "string" && ENTITIES.includes(sp.entity) ? sp.entity : undefined;
  const action = typeof sp.action === "string" && ACTIONS.includes(sp.action) ? sp.action : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const where = { entity, action };

  const [rows, total] = await Promise.all([
    db.auditLog.findMany({ where, include: { user: { select: { name: true, email: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE }),
    db.auditLog.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const link = (p: number) => {
    const u = new URLSearchParams();
    if (entity) u.set("entity", entity);
    if (action) u.set("action", action);
    u.set("page", String(p));
    return `/audit?${u}`;
  };

  return (
    <>
      <PageHeader title={t("audit.title")} subtitle={t("audit.subtitle")} crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.groupAdmin") }, { label: t("nav.audit") }]} />
      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <UrlSelect param="entity" label={t("audit.entity")} options={[{ value: "", label: `${t("audit.entity")}: ${t("common.all")}` }, ...ENTITIES.map((e) => ({ value: e, label: e }))]} />
          <UrlSelect param="action" label={t("audit.action")} options={[{ value: "", label: `${t("audit.action")}: ${t("common.all")}` }, ...ACTIONS.map((a) => ({ value: a, label: a }))]} />
          <span className="ml-auto text-[12px] text-muted">
            {t("common.total")}: {total}
          </span>
        </div>
        {rows.length === 0 ? (
          <EmptyState title={t("common.empty")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("audit.time")}</th>
                  <th>{t("audit.user")}</th>
                  <th>{t("audit.action")}</th>
                  <th>{t("audit.entity")}</th>
                  <th>{t("audit.changes")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const changes = r.action === "CREATE" ? [] : diff(r.before, r.after);
                  return (
                    <tr key={r.id} className="align-top">
                      <td className="text-[12.5px]">{fmtDate(locale, r.createdAt, true)}</td>
                      <td className="text-[12.5px]">
                        {r.user ? r.user.name : <span className="text-faint">{t("audit.system")}</span>}
                        {r.ip && <div className="text-[11px] text-faint">{r.ip}</div>}
                      </td>
                      <td>
                        <span className={`badge ${ACTION_BADGE[r.action] ?? "badge-muted"}`}>{r.action}</span>
                      </td>
                      <td className="text-[12.5px]">
                        {r.entity}
                        {r.entityId && <div className="max-w-[14rem] truncate font-mono text-[11px] text-faint">{r.entityId}</div>}
                      </td>
                      <td className="wrap text-[12px]">
                        {r.action === "CREATE" ? (
                          <span className="text-muted">{show((r.after as Record<string, unknown> | null)?.name ?? (r.after as Record<string, unknown> | null)?.fullName ?? (r.after as Record<string, unknown> | null)?.email)}</span>
                        ) : changes.length === 0 ? (
                          <span className="text-faint">—</span>
                        ) : (
                          <ul className="space-y-0.5">
                            {changes.slice(0, 8).map((c) => (
                              <li key={c.k}>
                                <span className="font-semibold">{c.k}</span>: <span className="text-neg line-through decoration-1">{show(c.b)}</span> → <span className="text-pos">{show(c.a)}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-line p-3 text-[12.5px]">
            {page > 1 && <a className="btn btn-sm" href={link(page - 1)}>‹</a>}
            <span className="text-muted">
              {page} / {pages}
            </span>
            {page < pages && <a className="btn btn-sm" href={link(page + 1)}>›</a>}
          </div>
        )}
      </div>
    </>
  );
}

import { db } from "@/lib/db";
import { can, getAccessibleStoreIds, getCurrentUser } from "@/lib/auth/current";

/** Download an evidence file. Requires view permission on the owning module and access to its store. */
export async function GET(_req: Request, ctx: RouteContext<"/api/attachments/[id]">) {
  const u = await getCurrentUser();
  if (!u) return new Response(null, { status: 401 });
  const { id } = await ctx.params;
  const att = await db.attachment.findUnique({ where: { id } });
  if (!att) return new Response(null, { status: 404 });

  let storeId: string | null = null;
  if (att.entity === "discipline") {
    if (!can(u, "discipline", "view")) return new Response(null, { status: 403 });
    storeId = (await db.disciplineRecord.findUnique({ where: { id: att.entityId }, select: { storeId: true } }))?.storeId ?? null;
  } else if (att.entity === "checklist") {
    if (!can(u, "operations", "view")) return new Response(null, { status: 403 });
    storeId = (await db.checklistRun.findUnique({ where: { id: att.entityId }, select: { storeId: true } }))?.storeId ?? null;
  } else return new Response(null, { status: 403 });

  const ids = await getAccessibleStoreIds();
  if (!storeId || (ids !== "ALL" && !ids.includes(storeId))) return new Response(null, { status: 403 });

  return new Response(new Uint8Array(att.data), {
    headers: {
      "Content-Type": att.mime,
      "Content-Length": String(att.size),
      "Content-Disposition": `inline; filename="${att.filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

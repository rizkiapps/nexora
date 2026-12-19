import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { UserError } from "@/lib/action";

export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024; // DB check allows 4 MB; Vercel caps a request at 4.5 MB
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

/** Magic-number check so a renamed file can't pass as an image/PDF. */
function sniff(b: Buffer): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  return null;
}

export async function saveAttachment(tx: Prisma.TransactionClient, a: { entity: string; entityId: string; file: File; userId: string }) {
  if (a.file.size > MAX_ATTACHMENT_BYTES) throw new UserError("attachment.tooBig", "evidence");
  const buf = Buffer.from(await a.file.arrayBuffer());
  const mime = sniff(buf);
  if (!mime || !ALLOWED.has(mime)) throw new UserError("attachment.badType", "evidence");
  const filename = a.file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "evidence";
  return tx.attachment.create({
    data: { entity: a.entity, entityId: a.entityId, filename, mime, size: buf.length, data: buf, uploadedById: a.userId },
    select: { id: true, filename: true, size: true, mime: true },
  });
}

import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/current";

// Serves the signed-in user's custom wallpaper as an image, so the
// (up to ~1 MB) data URL is not inlined into every HTML page.
export async function GET() {
  const u = await getCurrentUser();
  if (!u) return new Response(null, { status: 401 });
  const row = await db.user.findUnique({ where: { id: u.id }, select: { wallpaperData: true } });
  const m = row?.wallpaperData?.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!m) return new Response(null, { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "Content-Type": m[1], "Cache-Control": "private, max-age=86400" },
  });
}

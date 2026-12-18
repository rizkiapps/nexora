import { NextResponse, type NextRequest } from "next/server";

// Optimistic check only: no cookie → login page. The real session and
// permission checks happen on the server in every page and Server Function.
export function proxy(req: NextRequest) {
  const hasSession = req.cookies.has("nx_session");
  const { pathname, search } = req.nextUrl;
  const isLogin = pathname === "/login";

  if (!hasSession && !isLogin) {
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // PWA files (manifest, service worker, offline page, icons) and /.well-known (Android
  // app link verification for the APK) must load without a session.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|\\.well-known/|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};

import { NextResponse, type NextRequest } from "next/server";
import { readSession, SESSION_COOKIE } from "@/lib/auth/token";

/**
 * Routes that authenticate themselves:
 * - /login, /api/auth/*          sign-in
 * - /api/sync/*, /api/webhooks/* HMAC-signed machine-to-machine (Sellbird bridge)
 * - /d/*                         shared demos (unguessable token + visibility check in the page)
 */
const PUBLIC = [/^\/login$/, /^\/api\/auth\//, /^\/api\/sync\//, /^\/api\/webhooks\//, /^\/d\//, /^\/legacy-demos\//];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();
  const session = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|webp|svg|css|js|woff2?)$).*)"],
};

import { NextResponse } from "next/server";
import { login } from "@/lib/auth/session";

// Simple in-memory throttle per IP (best effort; add a WAF/rate-limit at the edge in production).
const attempts = new Map<string, { n: number; until: number }>();

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const a = attempts.get(ip);
  if (a && a.n >= 5 && a.until > Date.now()) return NextResponse.redirect(new URL("/login?e=locked", req.url), { status: 303 });
  const form = await req.formData();
  const email = String(form.get("email") ?? "").slice(0, 200);
  const password = String(form.get("password") ?? "").slice(0, 200);
  const next = String(form.get("next") ?? "/");
  const ok = email && password ? await login(email, password) : false;
  if (!ok) {
    const cur = a && a.until > Date.now() ? a : { n: 0, until: 0 };
    attempts.set(ip, { n: cur.n + 1, until: Date.now() + 15 * 60_000 });
    return NextResponse.redirect(new URL("/login?e=1", req.url), { status: 303 });
  }
  attempts.delete(ip);
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return NextResponse.redirect(new URL(safeNext, req.url), { status: 303 });
}

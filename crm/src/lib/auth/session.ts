import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { readSession, SESSION_COOKIE, signSession, SESSION_TTL_SECONDS, type Session } from "./token";
import { hashPassword, verifyPassword } from "./password";

export async function currentSession(): Promise<Session | null> {
  const jar = await cookies();
  return readSession(jar.get(SESSION_COOKIE)?.value);
}

/** Defense in depth: every server action / route re-checks the session, not only proxy.ts. */
export async function requireUser(): Promise<Session & { name: string }> {
  const s = await currentSession();
  if (!s) redirect("/login");
  const db = await getDb();
  const [u] = await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.id, s.uid));
  if (!u) redirect("/login");
  const fallback = s.email.split("@")[0];
  return { ...s, name: u.name && u.name !== "Owner" ? u.name : fallback };
}

/** For JSON route handlers: returns null instead of redirecting. */
export async function apiUser(): Promise<Session | null> {
  const s = await currentSession();
  if (!s) return null;
  const db = await getDb();
  const [u] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, s.uid));
  return u ? s : null;
}

export async function login(email: string, password: string): Promise<boolean> {
  const db = await getDb();
  const normalized = email.trim().toLowerCase();
  let [user] = await db.select().from(schema.users).where(eq(schema.users.email, normalized));

  // First-run bootstrap: if there are no users and ADMIN_EMAIL/ADMIN_PASSWORD are set, create the owner.
  if (!user) {
    const any = await db.select({ id: schema.users.id }).from(schema.users).limit(1);
    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (any.length === 0 && adminEmail && adminPassword && normalized === adminEmail && password === adminPassword) {
      [user] = await db
        .insert(schema.users)
        .values({ email: adminEmail, name: "Owner", passwordHash: await hashPassword(adminPassword), role: "owner" })
        .returning();
    }
  }
  if (!user || !(await verifyPassword(password, user.passwordHash))) return false;

  const token = await signSession({ uid: user.id, email: user.email, role: user.role });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  await db.insert(schema.auditLog).values({ actor: user.email, action: "login" });
  return true;
}

export async function logout() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

import { SignJWT, jwtVerify } from "jose";

/** Edge/Node-safe session token helpers (used by proxy.ts and server code). */
export const SESSION_COOKIE = "crm_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

function key(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SECRET must be set to at least 32 random characters.");
  }
  return new TextEncoder().encode(secret);
}

export type Session = { uid: string; email: string; role: string };

export async function signSession(s: Session): Promise<string> {
  return new SignJWT({ email: s.email, role: s.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(s.uid)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .setAudience("crm")
    .sign(key());
}

export async function readSession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { audience: "crm", algorithms: ["HS256"] });
    if (!payload.sub) return null;
    return { uid: payload.sub, email: String(payload.email ?? ""), role: String(payload.role ?? "member") };
  } catch {
    return null;
  }
}

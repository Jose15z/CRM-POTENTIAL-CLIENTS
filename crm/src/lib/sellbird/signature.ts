import { createHmac, timingSafeEqual } from "node:crypto";

/** Same scheme as Sellbird's webhooks: `t=<unix>,v1=<hex hmac_sha256(secret, "<t>." + body)>`. */
export const TOLERANCE_SECONDS = 300;

export function sign(secret: string, body: string, ts = Math.floor(Date.now() / 1000)): string {
  const mac = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
  return `t=${ts},v1=${mac}`;
}

export function verify(secret: string | undefined, body: string, header: string | null, now = Date.now() / 1000): boolean {
  if (!secret || secret.length < 32 || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const ts = Number(parts.t);
  if (!Number.isInteger(ts) || Math.abs(now - ts) > TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(sign(secret, body, ts).split("v1=")[1], "hex");
  const got = Buffer.from(String(parts.v1 ?? ""), "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

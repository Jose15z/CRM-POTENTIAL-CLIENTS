import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { currentSession } from "@/lib/auth/session";
import { verifyPreviewKey } from "./generate";
import { ownedCompany } from "@/lib/companies";

/** A demo is visible if shared by link, opened by its owner, or by the screenshot worker with a signed key. */
export async function loadDemoForViewer(token: string, key?: string | null) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const db = await getDb();
  const [d] = await db.select().from(schema.demos).where(eq(schema.demos.shareToken, token));
  if (!d) return null;
  if (d.visibility === "link" || verifyPreviewKey(token, key)) return d;
  const s = await currentSession();
  if (s && (await ownedCompany(db, s.uid, d.companyId))) return d;
  return null;
}

import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { buildDemoSpec, fetchStockImages, newShareToken, previewKey } from "./generate";
import { captureScreenshots, screenshotsAvailable } from "@/lib/analysis/screenshots";
import { logActivity } from "@/lib/companies";
import { sector as getSector } from "@/lib/scoring/sectors";

const STOCK_QUERY: Record<string, string> = {
  clinic: "modern medical clinic interior", law: "law office desk", realestate: "modern house exterior", restaurant: "restaurant dish plating",
  industrial: "industrial manufacturing", dealer: "used car dealership", hotel: "boutique hotel room", services: "professional office team",
};

export async function createDemo(db: DB, companyId: string) {
  const [c] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyId));
  if (!c) throw new Error("Empresa no encontrada");
  const sec = getSector(c.industryKey);
  const images = await fetchStockImages(STOCK_QUERY[sec.template] ?? "small business");
  // Their own words and team, already gathered by the site audit and contact search.
  const [audit] = await db.select({ d: schema.siteAudits.metaDescription }).from(schema.siteAudits).where(eq(schema.siteAudits.companyId, c.id)).orderBy(desc(schema.siteAudits.fetchedAt)).limit(1);
  const people = await db.select({ name: schema.contacts.name, title: schema.contacts.title }).from(schema.contacts).where(and(eq(schema.contacts.companyId, c.id), isNotNull(schema.contacts.name))).limit(4);
  const spec = buildDemoSpec(c, images, { about: audit?.d, people: people.filter((p): p is { name: string; title: string | null } => !!p.name) });
  const [demo] = await db.insert(schema.demos).values({ companyId, template: spec.template, spec, shareToken: newShareToken(), visibility: "private" }).returning();
  await logActivity(db, { companyId, type: "demo", body: `Demo generada (${spec.template}, ${spec.pages.length} páginas)`, meta: { demoId: demo.id } });
  return demo;
}

/** Desktop + mobile screenshots of a demo (local/worker only). */
export async function screenshotDemo(db: DB, demoId: string, baseUrl: string) {
  if (!screenshotsAvailable()) throw new Error("Las capturas se generan en local (npm run dev) o con el worker; no en Vercel.");
  const [d] = await db.select().from(schema.demos).where(eq(schema.demos.id, demoId));
  if (!d) throw new Error("Demo no encontrada");
  const url = d.legacyPath ? `${baseUrl}/d/${d.shareToken}?k=${previewKey(d.shareToken)}` : `${baseUrl}/d/${d.shareToken}?k=${previewKey(d.shareToken)}`;
  const shots = await captureScreenshots(url, `demos/${d.id}`, { allowLocal: true, fullPage: true });
  await db.update(schema.demos).set({ screenshots: [...shots, ...(d.screenshots ?? [])].slice(0, 12), updatedAt: new Date() }).where(eq(schema.demos.id, d.id));
  return shots;
}

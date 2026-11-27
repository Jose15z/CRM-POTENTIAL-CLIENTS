import { and, eq } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { auditWebsite } from "./site-audit";
import { findContacts } from "./contacts";
import { normalizePhone } from "@/lib/dedupe";
import { captureScreenshots, screenshotsAvailable } from "./screenshots";
import { rescore, logActivity } from "@/lib/companies";
import { sector as getSector } from "@/lib/scoring/sectors";

const HIRING = /(we'?re hiring|now hiring|join our team|careers|trabaja con nosotros|vacantes|ofertas de empleo|stellenangebote|nous recrutons|vacatures)/i;
const NEEDS_BOOKING = new Set(["clinic", "restaurant", "hotel", "beauty"]);

/** Audit a company's website, store evidence, derive signals and rescore. */
export async function analyzeCompanyWebsite(db: DB, companyId: string, opts: { screenshots?: boolean } = {}) {
  const [c] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyId));
  if (!c) throw new Error("Empresa no encontrada");
  if (!c.website) {
    await rescore(db, companyId);
    return { skipped: "Sin sitio web registrado" as const };
  }
  const r = await auditWebsite(c.website);
  let screenshots: { label: string; url: string }[] = [];
  let shotError: string | null = null;
  if ((opts.screenshots ?? true) && r.httpStatus && r.httpStatus < 400 && r.robotsAllowed && screenshotsAvailable()) {
    try {
      screenshots = await captureScreenshots(r.finalUrl ?? c.website, `audits/${companyId}`);
    } catch (e) {
      shotError = (e as Error).message;
    }
  }
  const [audit] = await db
    .insert(schema.siteAudits)
    .values({
      companyId,
      url: r.url,
      finalUrl: r.finalUrl,
      httpStatus: r.httpStatus,
      responseMs: r.responseMs,
      htmlBytes: r.htmlBytes,
      https: r.https,
      robotsAllowed: r.robotsAllowed,
      title: r.title,
      metaDescription: r.metaDescription,
      hasViewport: r.hasViewport,
      hasForm: r.hasForm,
      hasBooking: r.hasBooking,
      hasAnalytics: r.hasAnalytics,
      hasAdsPixel: r.hasAdsPixel,
      copyrightYear: r.copyrightYear,
      generator: r.generator,
      tech: r.tech,
      issues: r.issues,
      screenshots,
      error: [r.error, shotError && `Capturas: ${shotError}`].filter(Boolean).join(" · ") || null,
    })
    .returning();

  const sec = getSector(c.industryKey);
  const sigs: (typeof schema.signals.$inferInsert)[] = [];
  const evidenceUrl = r.finalUrl ?? r.url;
  if (r.hasAdsPixel) sigs.push({ companyId, code: "RUNS_ADS", label: "Píxel publicitario en el sitio", kind: "growth", source: "site-audit", evidenceUrl });
  if (HIRING.test(r.textExcerpt)) sigs.push({ companyId, code: "HIRING", label: "Menciona contratación en su web", kind: "growth", source: "site-audit", evidenceUrl, value: r.textExcerpt.match(HIRING)?.[0] });
  if (NEEDS_BOOKING.has(sec.key) && r.hasBooking === false) sigs.push({ companyId, code: "NO_ONLINE_BOOKING", label: "Sin reservas/citas online", kind: "need", source: "site-audit", evidenceUrl });
  if (r.websiteStatus === "none" && r.issues.some((i) => i.code === "DOMAIN_DOWN")) sigs.push({ companyId, code: "NO_WEBSITE_VERIFIED", label: "Dominio registrado no resuelve", kind: "need", source: "site-audit", evidenceUrl: r.url });
  for (const s of sigs) await db.insert(schema.signals).values(s).onConflictDoNothing();

  // Public emails/phones published on the company's own site become (unverified) contacts.
  for (const email of r.emails.slice(0, 3)) {
    const [ex] = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(and(eq(schema.contacts.companyId, companyId), eq(schema.contacts.email, email)));
    if (!ex) await db.insert(schema.contacts).values({ companyId, email, emailStatus: "unverified", sourceUrl: evidenceUrl, sourceLabel: "Publicado en su sitio web" });
  }
  const patch: Partial<typeof schema.companies.$inferInsert> = { researchedAt: new Date(), updatedAt: new Date() };
  if (r.websiteStatus !== "unknown") patch.websiteStatus = r.websiteStatus;
  if (!c.phone && r.phones[0]) patch.phone = r.phones[0];
  for (const s of r.socials) {
    if (/instagram/.test(s) && !c.instagram) patch.instagram = s;
    if (/facebook/.test(s) && !c.facebook) patch.facebook = s;
    if (/linkedin\.com\/company/.test(s) && !c.linkedin) patch.linkedin = s;
  }
  if (c.stage === "new_lead") patch.stage = "researched";
  await db.update(schema.companies).set(patch).where(eq(schema.companies.id, companyId));
  await db.insert(schema.facts).values({
    companyId,
    field: "website_audit",
    value: `${r.websiteStatus} · ${r.issues.length} problemas · HTTP ${r.httpStatus ?? "—"}`,
    status: r.error && !r.httpStatus ? "unavailable" : "confirmed",
    sourceUrl: evidenceUrl,
    sourceLabel: "Auditoría automática del sitio",
  });
  await logActivity(db, { companyId, type: "note", body: `Sitio analizado: ${r.issues.length} problemas detectados (${r.websiteStatus}).`, meta: { auditId: audit.id } });
  const score = await rescore(db, companyId);
  return { audit, score, textExcerpt: r.textExcerpt };
}

const fold = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/^dra?\.\s*/, "").trim();

/**
 * Reads the company's own site for people and public contact details and stores
 * them as contacts (email status "unverified": published, not verified).
 * Existing contacts are completed, never overwritten or duplicated.
 */
export async function enrichContacts(db: DB, companyId: string) {
  const [c] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyId));
  if (!c) throw new Error("Empresa no encontrada");
  if (!c.website) return { added: 0, updated: 0, skipped: "Sin sitio web" as const };
  const r = await findContacts(c.website, c.name);
  const existing = await db.select().from(schema.contacts).where(eq(schema.contacts.companyId, companyId));
  let added = 0;
  let updated = 0;
  const hasPrimary = existing.some((x) => x.isPrimary);
  let primarySet = hasPrimary;
  for (const f of r.contacts.slice(0, 12)) {
    const match =
      (f.email && existing.find((x) => x.email === f.email)) ||
      (f.name && existing.find((x) => x.name && fold(x.name) === fold(f.name!))) ||
      (!f.email && !f.name && f.phone && existing.find((x) => normalizePhone(x.phone) === normalizePhone(f.phone))) ||
      null;
    if (match) {
      const patch: Partial<typeof schema.contacts.$inferInsert> = {};
      if (!match.name && f.name) patch.name = f.name;
      if (!match.title && f.title) patch.title = f.title;
      if (!match.email && f.email) patch.email = f.email;
      if (!match.phone && f.phone) patch.phone = f.phone;
      if (Object.keys(patch).length) {
        await db.update(schema.contacts).set({ ...patch, updatedAt: new Date() }).where(eq(schema.contacts.id, match.id));
        updated++;
      }
      continue;
    }
    const isPrimary = !primarySet && f.kind === "person";
    if (isPrimary) primarySet = true;
    const [row] = await db
      .insert(schema.contacts)
      .values({ companyId, name: f.name, title: f.title, email: f.email, emailStatus: "unverified", phone: f.phone, sourceUrl: f.sourceUrl, sourceLabel: f.kind === "person" ? "Nombrado en su sitio web" : "Publicado en su sitio web", isPrimary })
      .returning();
    existing.push(row);
    added++;
  }
  const phone = r.contacts.find((x) => x.phone && x.kind !== "whatsapp")?.phone;
  const email = r.contacts.find((x) => x.email && x.kind === "generic")?.email;
  const patch: Partial<typeof schema.companies.$inferInsert> = { updatedAt: new Date() };
  if (!c.phone && phone) patch.phone = normalizePhone(phone) ?? undefined;
  if (!c.email && email) patch.email = email;
  if (c.stage === "researched" && r.contacts.some((x) => x.kind === "person")) patch.stage = "contact_identified";
  await db.update(schema.companies).set(patch).where(eq(schema.companies.id, companyId));
  await db.insert(schema.facts).values({
    companyId,
    field: "contact_search",
    value: r.error ?? `${r.contacts.length} datos de contacto en ${r.pages.length} páginas (${added} nuevos)`,
    status: r.error ? "unavailable" : "confirmed",
    sourceUrl: r.pages[0] ?? c.website,
    sourceLabel: `Búsqueda de contactos en: ${r.pages.slice(0, 6).join(", ")}`.slice(0, 900),
  });
  if (added || updated) await logActivity(db, { companyId, type: "note", body: `Contactos desde su web: ${added} nuevos, ${updated} completados.` });
  await rescore(db, companyId);
  return { added, updated, error: r.error };
}

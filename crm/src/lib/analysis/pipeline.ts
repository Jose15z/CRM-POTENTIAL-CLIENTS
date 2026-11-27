import { and, eq } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { auditWebsite } from "./site-audit";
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

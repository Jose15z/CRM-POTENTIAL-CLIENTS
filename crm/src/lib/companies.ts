import { and, desc, eq, or, inArray } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { dedupeKey, domainOf, normalizePhone } from "@/lib/dedupe";
import { scoreCompany } from "@/lib/scoring/score";
import { classifySector } from "@/lib/scoring/sectors";
import { findMarket } from "@/lib/scoring/markets";

type CompanyInsert = typeof schema.companies.$inferInsert;
export type Company = typeof schema.companies.$inferSelect;

export type FactInput = {
  field: string;
  value?: string | null;
  status: "confirmed" | "estimated" | "unavailable";
  sourceUrl?: string | null;
  sourceLabel?: string | null;
  observedAt?: Date;
};

/**
 * Find a likely duplicate by dedupe key, domain or phone. With `matchName`, also the
 * same name in the same city even when one side has a website and the other not.
 */
export async function findDuplicate(db: DB, ownerId: string, c: { name: string; country?: string | null; city?: string | null; website?: string | null; phone?: string | null }, matchName = false) {
  const key = dedupeKey(c);
  const domain = domainOf(c.website);
  const phone = normalizePhone(c.phone);
  const conds = [eq(schema.companies.dedupeKey, key)];
  if (matchName && domain) conds.push(eq(schema.companies.dedupeKey, dedupeKey({ ...c, website: null })));
  if (domain) conds.push(eq(schema.companies.domain, domain));
  if (phone) conds.push(eq(schema.companies.phone, phone));
  const [hit] = await db
    .select()
    .from(schema.companies)
    .where(and(eq(schema.companies.ownerId, ownerId), or(...conds)))
    .limit(1);
  return hit ?? null;
}

/**
 * Insert or merge a company. Existing non-empty values are kept unless the
 * incoming value is non-empty and `overwrite` is set; nothing is ever blanked.
 */
export async function upsertCompany(
  db: DB,
  ownerId: string,
  data: Omit<CompanyInsert, "ownerId" | "dedupeKey"> & { name: string },
  opts: { overwrite?: boolean; facts?: FactInput[]; matchName?: boolean } = {},
): Promise<{ company: Company; created: boolean }> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) if (v !== undefined && v !== null && v !== "") clean[k] = v;
  if (clean.phone) clean.phone = normalizePhone(String(clean.phone));
  clean.domain = domainOf(data.website) ?? undefined;
  if (!clean.industryKey) clean.industryKey = classifySector(`${data.sector ?? ""} ${data.description ?? ""} ${data.name}`);
  const market = findMarket(data.country);
  if (market) {
    clean.countryCode ??= market.code;
    if (!data.language) clean.language = market.language;
  }

  const existing = await findDuplicate(db, ownerId, { ...data, phone: data.phone ?? null }, opts.matchName);
  let company: Company;
  let created = false;
  if (existing) {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    for (const [k, v] of Object.entries(clean)) {
      const cur = (existing as Record<string, unknown>)[k];
      if (opts.overwrite || cur === null || cur === undefined || cur === "" || (k === "websiteStatus" && cur === "unknown")) patch[k] = v;
    }
    [company] = await db.update(schema.companies).set(patch).where(eq(schema.companies.id, existing.id)).returning();
  } else {
    [company] = await db
      .insert(schema.companies)
      .values({ ...(clean as CompanyInsert), ownerId, dedupeKey: dedupeKey(data) })
      .returning();
    created = true;
  }
  if (opts.facts?.length) {
    await db.insert(schema.facts).values(
      opts.facts.map((f) => ({ ...f, companyId: company.id, observedAt: f.observedAt ?? new Date() })),
    );
  }
  return { company, created };
}

/** Recompute and persist the explainable score from everything known about the company. */
export async function rescore(db: DB, companyId: string) {
  const [c] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyId));
  if (!c) return null;
  const [contacts, signals, audits] = await Promise.all([
    db.select().from(schema.contacts).where(eq(schema.contacts.companyId, companyId)),
    db.select().from(schema.signals).where(eq(schema.signals.companyId, companyId)),
    db.select().from(schema.siteAudits).where(eq(schema.siteAudits.companyId, companyId)).orderBy(desc(schema.siteAudits.fetchedAt)).limit(1),
  ]);
  const absenceChecked = signals.some((s) => s.code === "NO_WEBSITE_VERIFIED");
  const breakdown = scoreCompany({
    websiteStatus: c.websiteStatus,
    websiteAbsenceChecked: absenceChecked,
    auditIssues: audits[0]?.issues ?? [],
    country: c.country,
    industryKey: c.industryKey,
    rating: c.rating,
    reviewsCount: c.reviewsCount,
    employees: c.employees,
    contacts,
    companyEmail: c.email,
    companyPhone: c.phone,
    signals,
  });
  await db
    .update(schema.companies)
    .set({ score: breakdown.total, scoreBreakdown: breakdown, updatedAt: new Date() })
    .where(eq(schema.companies.id, companyId));
  return breakdown;
}

export async function rescoreMany(db: DB, ids: string[]) {
  for (const id of ids) await rescore(db, id);
}

export async function logActivity(db: DB, a: typeof schema.activities.$inferInsert) {
  const q = db.insert(schema.activities).values(a);
  if (a.externalId) await q.onConflictDoNothing({ target: schema.activities.externalId });
  else await q;
}

export async function companiesByIds(db: DB, ownerId: string, ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(schema.companies).where(and(eq(schema.companies.ownerId, ownerId), inArray(schema.companies.id, ids)));
}

/** Ownership check for child-entity operations. */
export async function ownedCompany(db: DB, ownerId: string, companyId: string) {
  const [c] = await db
    .select()
    .from(schema.companies)
    .where(and(eq(schema.companies.id, companyId), eq(schema.companies.ownerId, ownerId)));
  return c ?? null;
}

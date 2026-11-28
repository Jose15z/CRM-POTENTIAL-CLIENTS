import { and, asc, desc, eq, gte, ilike, inArray, or, sql, isNotNull, notExists, type SQL } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { normalizeName } from "@/lib/dedupe";

export type ProspectFilters = { q?: string; country?: string; industry?: string; web?: string; stage?: string; min?: number; verified?: boolean; dnc?: boolean; contact?: string; sort?: string; dir?: "asc" | "desc"; page?: number; per?: number };

export function parseFilters(sp: Record<string, string | string[] | undefined>): ProspectFilters {
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  return {
    q: g("q")?.slice(0, 100),
    country: g("country"),
    industry: g("industry"),
    web: g("web"),
    stage: g("stage"),
    min: g("min") ? Number(g("min")) : undefined,
    verified: g("verified") === "1",
    dnc: g("dnc") === "1",
    contact: g("contact") === "none" || g("contact") === "any" ? g("contact") : undefined,
    sort: g("sort") ?? "score",
    dir: g("dir") === "asc" ? "asc" : "desc",
    page: Math.max(1, Number(g("page") ?? 1) || 1),
    per: Math.min(200, Math.max(10, Number(g("per") ?? 50) || 50)),
  };
}

export async function queryProspects(db: DB, ownerId: string, f: ProspectFilters, opts: { all?: boolean } = {}) {
  const C = schema.companies;
  const where: SQL[] = [eq(C.ownerId, ownerId)];
  if (f.q) where.push(or(ilike(C.name, `%${f.q}%`), ilike(C.city, `%${f.q}%`), ilike(C.sector, `%${f.q}%`), ilike(C.website, `%${f.q}%`))!);
  if (f.country) where.push(eq(C.country, f.country));
  if (f.industry) where.push(eq(C.industryKey, f.industry));
  if (f.web === "poor") where.push(inArray(C.websiteStatus, ["poor", "outdated"]));
  else if (f.web) where.push(eq(C.websiteStatus, f.web));
  if (f.stage === "open") where.push(sql`${C.stage} not in ('won','lost')`);
  else if (f.stage) where.push(eq(C.stage, f.stage as never));
  if (f.min !== undefined && !Number.isNaN(f.min)) where.push(gte(C.score, f.min));
  if (!f.dnc) where.push(eq(C.doNotContact, false));
  if (f.verified) where.push(sql`exists (select 1 from contacts ct where ct.company_id = ${C.id} and ct.email_status = 'verified')`);
  if (f.contact === "none") where.push(noContactSql());
  else if (f.contact === "any") where.push(sql`not (${noContactSql()})`);
  const sortCol = { score: C.score, name: C.name, country: C.country, stage: C.stage, last: C.lastContactAt, next: C.nextActionAt, created: C.createdAt }[f.sort ?? "score"] ?? C.score;
  const order = f.dir === "asc" ? asc(sortCol) : desc(sortCol);
  const whereSql = and(...where);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(C).where(whereSql);
  const q = db.select().from(C).where(whereSql).orderBy(sql`${order} nulls last`, asc(C.name));
  const rows = opts.all ? await q.limit(5000) : await q.limit(f.per!).offset((f.page! - 1) * f.per!);
  const ids = rows.map((r) => r.id);
  const contacts = ids.length ? await db.select().from(schema.contacts).where(inArray(schema.contacts.companyId, ids)) : [];
  const primary = new Map<string, (typeof contacts)[number]>();
  const rank = (s: string) => ({ verified: 4, risky: 3, guess: 2, unverified: 1, invalid: 0 })[s] ?? 0;
  for (const c of contacts) {
    const cur = primary.get(c.companyId);
    const better = !cur || (c.name && !cur.name) || rank(c.emailStatus) > rank(cur.emailStatus);
    if (better) primary.set(c.companyId, c);
  }
  return { total: Number(total), rows: rows.map((r) => ({ ...r, contact: primary.get(r.id) ?? null })) };
}

export async function facetValues(db: DB, ownerId: string) {
  const C = schema.companies;
  const countries = await db.selectDistinct({ v: C.country }).from(C).where(eq(C.ownerId, ownerId)).orderBy(C.country);
  return { countries: countries.map((c) => c.v).filter(Boolean) as string[] };
}

/** Likely duplicates the unique key can't catch: same normalised name or same phone. */
export async function findDuplicateGroups(db: DB, ownerId: string) {
  const rows = await db.select({ id: schema.companies.id, name: schema.companies.name, city: schema.companies.city, country: schema.companies.country, phone: schema.companies.phone, domain: schema.companies.domain }).from(schema.companies).where(eq(schema.companies.ownerId, ownerId));
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    for (const key of [`n:${normalizeName(r.name)}`, r.phone ? `p:${r.phone}` : null]) {
      if (!key) continue;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
  }
  const seen = new Set<string>();
  return [...groups.values()].filter((g) => g.length > 1).filter((g) => {
    const k = g.map((x) => x.id).sort().join();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Companies with a website that has never been audited. */
export async function countUnaudited(db: DB, ownerId: string): Promise<number> {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.companies)
    .where(and(eq(schema.companies.ownerId, ownerId), isNotNull(schema.companies.website), notExists(db.select({ x: schema.siteAudits.id }).from(schema.siteAudits).where(eq(schema.siteAudits.companyId, schema.companies.id)))));
  return n;
}

/** Companies with a website whose pages were never searched for contacts. */
export async function countContactPending(db: DB, ownerId: string): Promise<number> {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.companies)
    .where(
      and(
        eq(schema.companies.ownerId, ownerId),
        isNotNull(schema.companies.website),
        eq(schema.companies.doNotContact, false),
        notExists(db.select({ x: schema.facts.id }).from(schema.facts).where(and(eq(schema.facts.companyId, schema.companies.id), eq(schema.facts.field, "contact_search")))),
      ),
    );
  return n;
}

/**
 * No way to reach the company: no email, phone or social profile on the company and
 * no contact person with email, phone or LinkedIn.
 */
export function noContactSql(): SQL {
  const C = schema.companies;
  return sql`(coalesce(${C.email}, '') = '' and coalesce(${C.phone}, '') = '' and coalesce(${C.instagram}, '') = '' and coalesce(${C.facebook}, '') = '' and coalesce(${C.linkedin}, '') = ''
    and not exists (select 1 from contacts ct where ct.company_id = ${C.id} and (coalesce(ct.email, '') <> '' or coalesce(ct.phone, '') <> '' or coalesce(ct.linkedin, '') <> '')))`;
}

/**
 * Companies safe to delete for lack of contact: nothing to reach them by, early stage,
 * and nothing left to search (no website, or its pages were already searched).
 */
export function deletableNoContactWhere(db: DB, ownerId: string): SQL {
  const C = schema.companies;
  return and(
    eq(C.ownerId, ownerId),
    noContactSql(),
    inArray(C.stage, ["new_lead", "researched"]),
    or(sql`coalesce(${C.website}, '') = ''`, sql`exists (select 1 from facts fx where fx.company_id = ${C.id} and fx.field = 'contact_search')`),
  )!;
}

export async function countDeletableNoContact(db: DB, ownerId: string): Promise<number> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.companies).where(deletableNoContactWhere(db, ownerId));
  return n;
}

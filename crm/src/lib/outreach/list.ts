import { and, countDistinct, desc, eq, ilike, inArray, max, or } from "drizzle-orm";
import { schema, type DB } from "@/lib/db";

export const OUTREACH_PER_PAGE = 50;

export type OutreachTab = "pending" | "sent";

/**
 * Messages for the Outreach page, paged by company so every message of a
 * company shows together and no pending draft is unreachable (a fixed row
 * limit used to hide low-score companies entirely).
 */
export async function listOutreach(db: DB, ownerId: string, opts: { tab: OutreachTab; q?: string; page?: number; per?: number }) {
  const C = schema.companies;
  const M = schema.messages;
  const per = opts.per ?? OUTREACH_PER_PAGE;
  const q = opts.q?.trim() ?? "";
  const statuses = opts.tab === "sent" ? ["sent"] : ["draft", "approved"];
  const where = and(
    eq(C.ownerId, ownerId),
    inArray(M.status, statuses),
    q ? or(ilike(C.name, `%${q}%`), ilike(M.toAddress, `%${q}%`), ilike(C.email, `%${q}%`)) : undefined,
  );

  const [{ total }] = await db.select({ total: countDistinct(C.id) }).from(M).innerJoin(C, eq(C.id, M.companyId)).where(where);
  const pages = Math.max(1, Math.ceil(total / per));
  const page = Math.min(pages, Math.max(1, Math.floor(opts.page ?? 1) || 1));

  const companyPage = await db
    .select({ id: C.id })
    .from(M).innerJoin(C, eq(C.id, M.companyId))
    .where(where)
    .groupBy(C.id, C.score)
    .orderBy(desc(C.score), desc(max(M.createdAt)), C.id)
    .limit(per).offset((page - 1) * per);
  const companyIds = companyPage.map((c) => c.id);

  const rows = companyIds.length
    ? await db
        .select({ m: M, company: { id: C.id, name: C.name, country: C.country, score: C.score, dnc: C.doNotContact, phone: C.phone, lastContactAt: C.lastContactAt } })
        .from(M).innerJoin(C, eq(C.id, M.companyId))
        .where(and(where, inArray(C.id, companyIds)))
        .orderBy(desc(M.createdAt))
    : [];

  // Keep the company order from the paged query.
  const groups = new Map<string, typeof rows>(companyIds.map((id) => [id, []]));
  for (const r of rows) groups.get(r.company.id)?.push(r);
  return { groups: [...groups.values()].filter((g) => g.length > 0), rows, total, page, pages, q };
}

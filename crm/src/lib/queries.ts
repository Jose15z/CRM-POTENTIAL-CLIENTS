import { and, count, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { toUsd } from "@/lib/ui";
import { sector as getSector } from "@/lib/scoring/sectors";

const OPEN_STAGES = ["new_lead", "researched", "qualified", "contact_identified", "proposal_ready", "contacted", "follow_up", "meeting_scheduled", "negotiation"];

export async function dashboardData(db: DB, ownerId: string) {
  const C = schema.companies;
  const own = eq(C.ownerId, ownerId);
  const companies = await db
    .select({ id: C.id, stage: C.stage, score: C.score, country: C.country, industryKey: C.industryKey, websiteStatus: C.websiteStatus, estimatedValue: C.estimatedValue, currency: C.currency, wonValue: C.wonValue, createdAt: C.createdAt, doNotContact: C.doNotContact })
    .from(C)
    .where(own);
  const ids = companies.map((c) => c.id);
  const inOwn = <T extends { companyId: unknown }>(t: T) => (ids.length ? inArray((t as unknown as typeof schema.contacts).companyId, ids) : sql`false`);

  const [contactsAgg] = await db
    .select({ total: count(), verified: sql<number>`count(*) filter (where ${schema.contacts.emailStatus} = 'verified')`, named: sql<number>`count(*) filter (where ${schema.contacts.name} is not null)` })
    .from(schema.contacts)
    .where(inOwn(schema.contacts));
  const [proposals] = await db.select({ n: count() }).from(schema.proposals).where(inOwn(schema.proposals));
  const acts = await db
    .select({ type: schema.activities.type, occurredAt: schema.activities.occurredAt })
    .from(schema.activities)
    .where(and(inOwn(schema.activities), inArray(schema.activities.type, ["email_sent", "whatsapp_sent", "linkedin_sent", "email_received", "meeting"])));
  const endToday = new Date();
  endToday.setHours(23, 59, 59, 999);
  const [due] = await db.select({ n: count() }).from(schema.tasks).where(and(inOwn(schema.tasks), eq(schema.tasks.status, "open"), lte(schema.tasks.dueAt, endToday)));

  const by = <K extends string>(rows: typeof companies, key: (r: (typeof companies)[number]) => K | null | undefined) => {
    const m = new Map<string, number>();
    for (const r of rows) {
      const k = key(r) || "—";
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  };
  const active = companies.filter((c) => c.stage !== "lost");
  const won = companies.filter((c) => c.stage === "won");
  const lost = companies.filter((c) => c.stage === "lost");
  const pipelineUsd = companies.filter((c) => OPEN_STAGES.includes(c.stage)).reduce((s, c) => s + toUsd(c.estimatedValue, c.currency), 0);
  const closedUsd = won.reduce((s, c) => s + toUsd(c.wonValue ?? c.estimatedValue, c.currency), 0);
  const sent = acts.filter((a) => a.type.endsWith("_sent")).length;
  const replies = acts.filter((a) => a.type === "email_received").length;
  const weekAgo = Date.now() - 7 * 86400_000;

  // Weekly series (last 10 weeks)
  const weeks: { week: string; start: number }[] = [];
  const now = new Date();
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  for (let i = 9; i >= 0; i--) {
    const d = new Date(monday.getTime() - i * 7 * 86400_000);
    weeks.push({ week: d.toLocaleDateString("es-CO", { day: "numeric", month: "short" }), start: d.getTime() });
  }
  const bucket = (t: number) => {
    for (let i = weeks.length - 1; i >= 0; i--) if (t >= weeks[i].start) return i;
    return -1;
  };
  const evolution = weeks.map((w) => ({ week: w.week, prospectos: 0, enviados: 0, respuestas: 0 }));
  for (const c of companies) {
    const i = bucket(new Date(c.createdAt).getTime());
    if (i >= 0) evolution[i].prospectos++;
  }
  for (const a of acts) {
    const i = bucket(new Date(a.occurredAt).getTime());
    if (i < 0) continue;
    if (a.type.endsWith("_sent")) evolution[i].enviados++;
    if (a.type === "email_received") evolution[i].respuestas++;
  }

  const funnelOrder = OPEN_STAGES.concat("won");
  const reached = (stage: string) => companies.filter((c) => c.stage !== "lost" && funnelOrder.indexOf(c.stage) >= funnelOrder.indexOf(stage)).length;
  const funnel = ["researched", "qualified", "contact_identified", "proposal_ready", "contacted", "meeting_scheduled", "negotiation", "won"].map((s) => ({ name: s, value: reached(s) }));

  const marketMap = new Map<string, { name: string; prospects: number; priority: number; valueUsd: number }>();
  for (const c of active) {
    const k = c.country || "—";
    const m = marketMap.get(k) ?? { name: k, prospects: 0, priority: 0, valueUsd: 0 };
    m.prospects++;
    if (c.score >= 70) m.priority++;
    m.valueUsd += toUsd(c.estimatedValue, c.currency);
    marketMap.set(k, m);
  }

  return {
    metrics: {
      companies: companies.length,
      newProspects: companies.filter((c) => new Date(c.createdAt).getTime() >= weekAgo).length,
      priority: active.filter((c) => c.score >= 70).length,
      noWebsite: active.filter((c) => c.websiteStatus === "none").length,
      outdated: active.filter((c) => c.websiteStatus === "outdated" || c.websiteStatus === "poor").length,
      contacts: Number(contactsAgg?.total ?? 0),
      contactsNamed: Number(contactsAgg?.named ?? 0),
      verified: Number(contactsAgg?.verified ?? 0),
      proposals: Number(proposals?.n ?? 0),
      sent,
      replies,
      followUpsDue: Number(due?.n ?? 0),
      meetings: companies.filter((c) => c.stage === "meeting_scheduled").length,
      won: won.length,
      lost: lost.length,
      pipelineUsd,
      closedUsd,
      conversion: won.length + lost.length ? won.length / (won.length + lost.length) : null,
      replyRate: sent ? replies / sent : null,
    },
    byCountry: by(active, (c) => c.country).slice(0, 10),
    byIndustry: by(active, (c) => getSector(c.industryKey).label).slice(0, 10),
    byTier: [
      { name: "Máxima (85+)", value: active.filter((c) => c.score >= 85).length },
      { name: "Muy interesante (70–84)", value: active.filter((c) => c.score >= 70 && c.score < 85).length },
      { name: "Potencial (50–69)", value: active.filter((c) => c.score >= 50 && c.score < 70).length },
      { name: "Baja (<50)", value: active.filter((c) => c.score < 50).length },
    ],
    evolution,
    funnel,
    markets: [...marketMap.values()].sort((a, b) => b.priority - a.priority || b.prospects - a.prospects).slice(0, 8),
    revenue: [{ name: "Pipeline abierto", value: Math.round(pipelineUsd) }, { name: "Cerrado (ganado)", value: Math.round(closedUsd) }],
  };
}

export async function topActions(db: DB, ownerId: string) {
  const C = schema.companies;
  const endToday = new Date();
  endToday.setHours(23, 59, 59, 999);
  const dueTasks = await db
    .select({ id: schema.tasks.id, title: schema.tasks.title, dueAt: schema.tasks.dueAt, kind: schema.tasks.kind, companyId: C.id, company: C.name, stage: C.stage })
    .from(schema.tasks)
    .innerJoin(C, eq(C.id, schema.tasks.companyId))
    .where(and(eq(C.ownerId, ownerId), eq(schema.tasks.status, "open"), lte(schema.tasks.dueAt, endToday), eq(C.doNotContact, false)))
    .orderBy(schema.tasks.dueAt)
    .limit(8);
  const best = await db
    .select({ id: C.id, name: C.name, country: C.country, score: C.score, stage: C.stage, websiteStatus: C.websiteStatus, nextAction: C.nextAction })
    .from(C)
    .where(and(eq(C.ownerId, ownerId), inArray(C.stage, ["new_lead", "researched", "qualified", "contact_identified", "proposal_ready"]), eq(C.doNotContact, false), gte(C.score, 40)))
    .orderBy(desc(C.score))
    .limit(8);
  return { dueTasks, best };
}

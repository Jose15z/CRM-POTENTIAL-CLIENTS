/**
 * Applies data pushed by the local Sellbird bridge, and Sellbird webhook events.
 * Sellbird stays the source of truth for what it owns (its prospects, outbox,
 * replies); the CRM keeps its own pipeline and never writes back except through
 * queued commands the bridge executes locally.
 */
import { and, eq } from "drizzle-orm";
import { MARKETS, findMarket } from "@/lib/scoring/markets";
import { MAJOR_CITIES } from "@/lib/discovery/cities";
import { dedupeKey } from "@/lib/dedupe";
import { z } from "zod";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { upsertCompany, logActivity, rescore } from "@/lib/companies";
import type { Stage } from "@/lib/db/schema";

const s = z.string().nullish().transform((v) => (v ?? "").trim());

export const SyncBatch = z.object({
  batchId: z.string().min(8).max(100),
  companies: z.array(z.object({ id: z.string(), name: s, domain: s, website: s, description: s, industry: s, company_size: s, location: s, source_url: s, updated_at: s })).max(2000).default([]),
  prospects: z
    .array(z.object({ id: z.string(), company_id: s, first_name: s, last_name: s, email: s, email_status: s, email_verified: z.coerce.number().nullish(), phone: s, linkedin_url: s, title: s, source_url: s, status: s, stage: s, company: s, updated_at: s }))
    .max(5000)
    .default([]),
  observations: z.array(z.object({ id: z.string(), company_id: s, signal_code: z.string(), value_text: s, value_num: z.number().nullish(), confidence: z.number().nullish(), evidence_url: s, observed_at: s })).max(10000).default([]),
  outbox: z.array(z.object({ id: z.string(), prospect_id: s, to_email: s, subject: s, body: s, status: s, sent_at: s, step: z.coerce.number().nullish() })).max(5000).default([]),
  conversations: z.array(z.object({ id: z.string(), prospect_id: s, intent: s, status: s, thread_json: s, updated_at: s })).max(5000).default([]),
  suppressions: z.array(z.object({ kind: z.string(), value: z.string(), reason: s })).max(10000).default([]),
  meta: z.record(z.string(), z.unknown()).optional(),
});
export type SyncBatch = z.infer<typeof SyncBatch>;

/** Sellbird signal codes → CRM timing/need codes used by the scoring engine. */
const SIGNAL_MAP: Record<string, { code: string; kind: string }> = {
  FUNDING_ROUND: { code: "FUNDING_ROUND", kind: "growth" },
  YC_BACKED: { code: "FUNDING_ROUND", kind: "growth" },
  ACCELERATOR: { code: "FUNDING_ROUND", kind: "growth" },
  HIRING: { code: "HIRING", kind: "growth" },
  HIRING_ROLE: { code: "HIRING", kind: "growth" },
  RUNS_ADS: { code: "RUNS_ADS", kind: "growth" },
  GOOGLE_ADS: { code: "RUNS_ADS", kind: "growth" },
  META_ADS: { code: "RUNS_ADS", kind: "growth" },
  NO_ONLINE_BOOKING: { code: "NO_ONLINE_BOOKING", kind: "need" },
  NO_WEBSITE: { code: "NO_WEBSITE_VERIFIED", kind: "need" },
};

export async function syncOwner(db: DB): Promise<string> {
  const email = process.env.SELLBIRD_OWNER_EMAIL?.toLowerCase();
  const [u] = email
    ? await db.select().from(schema.users).where(eq(schema.users.email, email))
    : await db.select().from(schema.users).where(eq(schema.users.role, "owner")).limit(1);
  if (!u) throw new Error("No owner user to attach synced data to");
  return u.id;
}

const US_STATES = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" "));
const fold = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/**
 * Sellbird writes locations as "Miami, FL", "Madrid, Spain" or just "Madrid".
 * Turn them into the CRM's market names so filters, scoring and dedupe agree.
 */
export function parseLocation(location?: string | null): { city?: string; country?: string; countryCode?: string } {
  const parts = (location ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return {};
  const city = parts[0];
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  const us = MARKETS.find((m) => m.code === "US")!;
  if (US_STATES.has(last.toUpperCase()) && last.length === 2) return { city, country: us.name, countryCode: "US" };
  const market = last ? findMarket(last) : undefined;
  if (market) return { city, country: market.name, countryCode: market.code };
  // Only a city: use the market whose main cities include it.
  const hit = Object.entries(MAJOR_CITIES).find(([, cities]) => cities.some((c) => fold(c.name) === fold(city)));
  if (hit) {
    const m = MARKETS.find((x) => x.code === hit[0]);
    if (m) return { city, country: m.name, countryCode: m.code };
  }
  return { city, country: last || undefined };
}

export async function applySyncBatch(db: DB, batch: SyncBatch) {
  const ownerId = await syncOwner(db);
  const sbCompany = new Map<string, string>(); // sellbird company id -> crm id
  const touched = new Set<string>();
  const stats = { companies: 0, contacts: 0, signals: 0, messages: 0, replies: 0, suppressions: 0 };

  const findBySellbird = async (sbId: string) => {
    if (sbCompany.has(sbId)) return sbCompany.get(sbId)!;
    const [c] = await db.select({ id: schema.companies.id }).from(schema.companies).where(and(eq(schema.companies.ownerId, ownerId), eq(schema.companies.sellbirdId, sbId)));
    if (c) sbCompany.set(sbId, c.id);
    return c?.id ?? null;
  };

  for (const c of batch.companies) {
    if (!c.name) continue;
    const loc = parseLocation(c.location);
    const known = await findBySellbird(c.id);
    if (known) {
      // Re-sync of a company we already have: fix where it is, never duplicate it.
      const [cur] = await db.select().from(schema.companies).where(eq(schema.companies.id, known));
      if (cur && loc.country && (cur.country !== loc.country || cur.countryCode !== loc.countryCode)) {
        await db
          .update(schema.companies)
          .set({ country: loc.country, countryCode: loc.countryCode ?? cur.countryCode, city: cur.city || loc.city, dedupeKey: dedupeKey({ name: cur.name, country: loc.country, city: cur.city || loc.city, website: cur.website }), updatedAt: new Date() })
          .where(eq(schema.companies.id, known));
      }
      touched.add(known);
      stats.companies++;
      continue;
    }
    const { company } = await upsertCompany(db, ownerId, {
      name: c.name,
      website: c.website || (c.domain ? `https://${c.domain}` : undefined),
      description: c.description || undefined,
      sector: c.industry || undefined,
      sizeEstimate: c.company_size || undefined,
      city: loc.city,
      country: loc.country,
      countryCode: loc.countryCode,
      source: "sellbird",
      sellbirdId: c.id,
    }, { facts: c.source_url ? [{ field: "source", value: "Sellbird discovery", status: "confirmed", sourceUrl: c.source_url, sourceLabel: "Sellbird" }] : [] });
    if (!company.sellbirdId) await db.update(schema.companies).set({ sellbirdId: c.id }).where(eq(schema.companies.id, company.id));
    sbCompany.set(c.id, company.id);
    touched.add(company.id);
    stats.companies++;
  }

  const prospectCompany = new Map<string, string>();
  for (const p of batch.prospects) {
    let cid = p.company_id ? await findBySellbird(p.company_id) : null;
    if (!cid && p.company) cid = (await upsertCompany(db, ownerId, { name: p.company, source: "sellbird" })).company.id;
    if (!cid) continue;
    prospectCompany.set(p.id, cid);
    const name = [p.first_name, p.last_name].filter(Boolean).join(" ") || null;
    const status = p.email_status || (p.email_verified ? "verified" : p.email ? "guess" : "unverified");
    const emailStatus = ["verified", "risky", "guess", "invalid"].includes(status) ? status : status === "catch_all" || status === "catch-all" ? "risky" : "unverified";
    const [ex] = await db.select().from(schema.contacts).where(eq(schema.contacts.sellbirdId, p.id));
    const values = { name, title: p.title || null, email: p.email?.toLowerCase() || null, emailStatus, phone: p.phone || null, linkedin: p.linkedin_url || null, sourceUrl: p.source_url || null, sourceLabel: "Sellbird (página del negocio)", updatedAt: new Date() };
    if (ex) await db.update(schema.contacts).set(values).where(eq(schema.contacts.id, ex.id));
    else await db.insert(schema.contacts).values({ ...values, companyId: cid, sellbirdId: p.id, isPrimary: true });
    if (p.status === "opted_out" || p.status === "unsubscribed") await optOut(db, cid, p.email, "Sellbird: baja solicitada");
    const stage = mapStage(p.stage);
    if (stage) await advanceStage(db, cid, stage);
    else {
      const [c] = await db.select({ stage: schema.companies.stage }).from(schema.companies).where(eq(schema.companies.id, cid));
      if (c && ["new_lead", "researched", "qualified"].includes(c.stage) && name) await db.update(schema.companies).set({ stage: "contact_identified" }).where(eq(schema.companies.id, cid));
    }
    touched.add(cid);
    stats.contacts++;
  }

  for (const o of batch.observations) {
    const map = SIGNAL_MAP[o.signal_code];
    const cid = o.company_id ? await findBySellbird(o.company_id) : null;
    if (!cid) continue;
    await db
      .insert(schema.signals)
      .values({ companyId: cid, code: map?.code ?? o.signal_code, label: o.signal_code, value: o.value_text || (o.value_num != null ? String(o.value_num) : null), kind: map?.kind ?? "info", evidenceUrl: o.evidence_url || null, source: "sellbird", confidence: o.confidence ?? 1, observedAt: o.observed_at ? new Date(o.observed_at) : new Date() })
      .onConflictDoUpdate({ target: [schema.signals.companyId, schema.signals.code, schema.signals.source], set: { value: o.value_text || null, observedAt: new Date() } });
    touched.add(cid);
    stats.signals++;
  }

  const cidForProspect = async (pid: string) => {
    if (prospectCompany.has(pid)) return prospectCompany.get(pid)!;
    const [c] = await db.select({ companyId: schema.contacts.companyId }).from(schema.contacts).where(eq(schema.contacts.sellbirdId, pid));
    return c?.companyId ?? null;
  };

  for (const m of batch.outbox) {
    if (m.status !== "sent") continue; // drafts stay in Sellbird, where they're approved
    const cid = await cidForProspect(m.prospect_id);
    if (!cid) continue;
    await logActivity(db, { companyId: cid, type: "email_sent", channel: "email", direction: "out", subject: m.subject, body: m.body, meta: { via: "sellbird", to: m.to_email, step: m.step }, externalId: `sellbird:outbox:${m.id}`, occurredAt: m.sent_at ? new Date(m.sent_at) : new Date() });
    await db.update(schema.companies).set({ lastContactAt: m.sent_at ? new Date(m.sent_at) : new Date() }).where(eq(schema.companies.id, cid));
    await advanceStage(db, cid, (m.step ?? 1) > 1 ? "follow_up" : "contacted");
    stats.messages++;
  }

  for (const cv of batch.conversations) {
    const cid = await cidForProspect(cv.prospect_id);
    if (!cid) continue;
    let thread: { sender?: string; content?: string; timestamp?: string }[] = [];
    try {
      thread = JSON.parse(cv.thread_json || "[]");
    } catch {
      /* keep empty */
    }
    let i = 0;
    for (const msg of thread) {
      i++;
      const inbound = msg.sender === "prospect";
      if (!inbound) continue;
      await logActivity(db, { companyId: cid, type: "email_received", channel: "email", direction: "in", body: (msg.content ?? "").slice(0, 20000), meta: { via: "sellbird", intent: cv.intent }, externalId: `sellbird:conv:${cv.id}:${i}`, occurredAt: msg.timestamp ? new Date(msg.timestamp) : new Date() });
      stats.replies++;
    }
    if (cv.intent === "unsubscribe" || cv.intent === "not_interested") {
      if (cv.intent === "unsubscribe") await optOut(db, cid, null, "Respuesta: pidió no ser contactado");
      else await db.update(schema.companies).set({ stage: "lost", lostReason: "No interesado (respuesta)" }).where(eq(schema.companies.id, cid));
    } else if (cv.intent === "interested" || cv.intent === "accepted_offer") await advanceStage(db, cid, "follow_up");
  }

  for (const sp of batch.suppressions) {
    await db.insert(schema.suppressions).values({ kind: sp.kind, value: sp.value.toLowerCase(), reason: sp.reason || "sellbird", source: "sellbird" }).onConflictDoNothing();
    stats.suppressions++;
  }

  for (const id of touched) await rescore(db, id);
  await db.insert(schema.syncState).values({ key: "sellbird.last_sync", value: { at: new Date().toISOString(), stats, meta: batch.meta ?? {} } }).onConflictDoUpdate({ target: schema.syncState.key, set: { value: { at: new Date().toISOString(), stats, meta: batch.meta ?? {} }, updatedAt: new Date() } });
  return stats;
}

const STAGE_ORDER: Stage[] = ["new_lead", "researched", "qualified", "contact_identified", "proposal_ready", "contacted", "follow_up", "meeting_scheduled", "negotiation", "won", "lost"];

function mapStage(sb: string): Stage | null {
  return ({ talking: "follow_up", meeting_booked: "meeting_scheduled", proposal: "negotiation", won: "won", lost: "lost" } as Record<string, Stage>)[sb] ?? null;
}

/** Moves forward only (never undoes a manual move further down the pipeline), except won/lost. */
export async function advanceStage(db: DB, companyId: string, to: Stage, by = "sellbird") {
  const [c] = await db.select({ stage: schema.companies.stage }).from(schema.companies).where(eq(schema.companies.id, companyId));
  if (!c || c.stage === to || c.stage === "won" || c.stage === "lost") return;
  if (to !== "won" && to !== "lost" && STAGE_ORDER.indexOf(to) < STAGE_ORDER.indexOf(c.stage)) return;
  await db.update(schema.companies).set({ stage: to, updatedAt: new Date() }).where(eq(schema.companies.id, companyId));
  await logActivity(db, { companyId, type: "stage_change", body: `${c.stage} → ${to}`, meta: { from: c.stage, to, by } });
}

export async function optOut(db: DB, companyId: string, email: string | null | undefined, reason: string) {
  await db.update(schema.companies).set({ doNotContact: true, doNotContactReason: reason, stage: "lost", lostReason: reason }).where(eq(schema.companies.id, companyId));
  if (email) await db.insert(schema.suppressions).values({ kind: "email", value: email.toLowerCase(), reason, source: "crm" }).onConflictDoNothing();
  await db.update(schema.messages).set({ status: "cancelled" }).where(and(eq(schema.messages.companyId, companyId), eq(schema.messages.status, "draft")));
  await db.update(schema.messages).set({ status: "cancelled" }).where(and(eq(schema.messages.companyId, companyId), eq(schema.messages.status, "approved")));
  await db.update(schema.tasks).set({ status: "cancelled" }).where(and(eq(schema.tasks.companyId, companyId), eq(schema.tasks.status, "open")));
  await logActivity(db, { companyId, type: "opt_out", body: reason });
}

/** Sellbird webhook events (reply.received, meeting.booked, stage.changed, lead.created). */
export async function applySellbirdEvent(db: DB, evt: { id: string; type: string; data: Record<string, unknown> }) {
  const person = (evt.data.person ?? {}) as { id?: string; email?: string; name?: string; company?: string; stage?: string };
  const ownerId = await syncOwner(db);
  let cid: string | null = null;
  if (person.id) {
    const [c] = await db.select({ companyId: schema.contacts.companyId }).from(schema.contacts).where(eq(schema.contacts.sellbirdId, person.id));
    cid = c?.companyId ?? null;
  }
  if (!cid && person.company) cid = (await upsertCompany(db, ownerId, { name: person.company, source: "sellbird" })).company.id;
  if (!cid) return { ignored: true };
  if (person.id && person.email) {
    const [ex] = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(eq(schema.contacts.sellbirdId, person.id));
    if (!ex) await db.insert(schema.contacts).values({ companyId: cid, sellbirdId: person.id, email: person.email.toLowerCase(), name: person.name ?? null, emailStatus: "unverified", sourceLabel: "Sellbird" });
  }
  switch (evt.type) {
    case "reply.received": {
      const intent = String(evt.data.intent ?? "");
      await logActivity(db, { companyId: cid, type: "email_received", channel: "email", direction: "in", body: String(evt.data.text ?? "").slice(0, 20000), meta: { intent, needsYou: evt.data.needs_you, via: "sellbird" }, externalId: `sellbird:evt:${evt.id}` });
      if (intent === "unsubscribe") await optOut(db, cid, person.email, "Respuesta: pidió no ser contactado");
      else {
        await advanceStage(db, cid, "follow_up");
        await db.insert(schema.tasks).values({ companyId: cid, title: `Responder a ${person.name ?? person.email ?? "prospecto"} (${intent || "respuesta"})`, kind: "follow_up", dueAt: new Date() });
      }
      break;
    }
    case "meeting.booked": {
      const meeting = (evt.data.meeting ?? {}) as { starts_at?: string | null };
      await logActivity(db, { companyId: cid, type: "meeting", body: "Reunión agendada (Sellbird)", meta: meeting, externalId: `sellbird:evt:${evt.id}` });
      await advanceStage(db, cid, "meeting_scheduled");
      await db.insert(schema.tasks).values({ companyId: cid, title: "Reunión con el prospecto", kind: "meeting", dueAt: meeting.starts_at ? new Date(meeting.starts_at) : null });
      break;
    }
    case "stage.changed": {
      const to = mapStage(String(evt.data.to ?? ""));
      if (to) await advanceStage(db, cid, to);
      break;
    }
    case "lead.created":
      await logActivity(db, { companyId: cid, type: "sellbird", body: `Lead creado en Sellbird (${String(evt.data.found_via ?? "")})`, externalId: `sellbird:evt:${evt.id}` });
      break;
  }
  await rescore(db, cid);
  return { companyId: cid };
}

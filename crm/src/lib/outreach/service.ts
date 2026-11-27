import { createHash } from "node:crypto";
import { and, desc, eq, gte, ne, or } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { buildMessages, buildProposal, type OutreachContext } from "./templates";
import { aiConfigured, generateStructured, AiUnavailable, untrusted } from "@/lib/ai/client";
import { logActivity } from "@/lib/companies";

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

export function senderIdentity() {
  return {
    name: process.env.SENDER_NAME || "Jose Manuel Rodriguez",
    title: process.env.SENDER_TITLE || "desarrollador web independiente",
    site: process.env.SENDER_SITE || null,
  };
}

export async function outreachContext(db: DB, companyId: string): Promise<OutreachContext> {
  const [c] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyId));
  if (!c) throw new Error("Empresa no encontrada");
  const [contacts, audits, demos] = await Promise.all([
    db.select().from(schema.contacts).where(eq(schema.contacts.companyId, companyId)),
    db.select().from(schema.siteAudits).where(eq(schema.siteAudits.companyId, companyId)).orderBy(desc(schema.siteAudits.fetchedAt)).limit(1),
    db.select().from(schema.demos).where(eq(schema.demos.companyId, companyId)).orderBy(desc(schema.demos.createdAt)).limit(1),
  ]);
  const primary = contacts.find((x) => x.isPrimary && x.name) ?? contacts.find((x) => x.name);
  const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  const demo = demos[0];
  return {
    company: c,
    contactName: primary?.name ?? null,
    issues: audits[0]?.issues ?? [],
    demoUrl: demo && demo.visibility === "link" && base ? `${base}/d/${demo.shareToken}` : null,
    sender: senderIdentity(),
  };
}

const AiCopy = z.object({
  email_subject: z.string(),
  email_body: z.string(),
  linkedin: z.string(),
  whatsapp: z.string(),
  followup: z.string(),
  value_prop: z.string(),
});

/** Create a proposal + draft messages. Drafts never send by themselves. */
export async function generateOutreach(db: DB, companyId: string, opts: { useAi?: boolean } = {}) {
  const ctx = await outreachContext(db, companyId);
  const p = buildProposal(ctx);
  let msgs = buildMessages(ctx, p);
  let generatedBy = "template";
  let aiNote: string | null = null;

  if (opts.useAi && aiConfigured()) {
    try {
      const facts = {
        company: ctx.company.name, city: ctx.company.city, country: ctx.company.country, sector: ctx.company.sector,
        website_status: ctx.company.websiteStatus, observed_issues: ctx.issues.map((i) => `${i.message} — evidence: ${i.evidence}`),
        research_problems: ctx.company.research?.problems ?? [], proposal: p, demo_url: ctx.demoUrl, contact_first_name: ctx.contactName?.split(" ")[0] ?? null,
        sender: ctx.sender,
      };
      const { data } = await generateStructured(db, {
        operation: "outreach_copy",
        schema: AiCopy,
        effort: "low",
        prompt:
          `Write outreach in language "${ctx.company.language}" for this prospect. Rules: sound like one person writing, ` +
          `under 120 words for email, under 300 characters for LinkedIn, mention only the observed problems listed, ` +
          `no generic flattery, one clear call to action, include an opt-out line in email/WhatsApp/follow-up, ` +
          `say the demo is a concept mock-up if you mention it. Draft template for reference:\n${msgs.email.body}\n\n` +
          untrusted("crm-record", JSON.stringify(facts)),
      });
      msgs = { email: { subject: data.email_subject, body: data.email_body }, linkedin: data.linkedin, whatsapp: data.whatsapp, followup: data.followup };
      p.valueProp = data.value_prop;
      generatedBy = "ai";
    } catch (e) {
      aiNote = e instanceof AiUnavailable ? e.message : String(e);
    }
  }

  const [proposal] = await db.insert(schema.proposals).values({ companyId, ...p, generatedBy }).returning();
  const contacts = await db.select().from(schema.contacts).where(eq(schema.contacts.companyId, companyId));
  const emailContact = contacts.find((c) => c.email && c.emailStatus !== "invalid" && c.isPrimary) ?? contacts.find((c) => c.email && c.emailStatus !== "invalid");
  const toEmail = emailContact?.email ?? ctx.company.email ?? null;
  const rows = [
    { channel: "email", subject: msgs.email.subject, body: msgs.email.body, toAddress: toEmail, contactId: emailContact?.id },
    { channel: "linkedin", subject: null, body: msgs.linkedin, toAddress: ctx.company.linkedin ?? null, contactId: undefined },
    { channel: "whatsapp", subject: null, body: msgs.whatsapp, toAddress: ctx.company.phone ?? null, contactId: undefined },
    { channel: "followup", subject: `Re: ${msgs.email.subject}`, body: msgs.followup, toAddress: toEmail, contactId: emailContact?.id },
  ];
  // Replace previous unapproved drafts so the outbox doesn't pile up duplicates.
  await db.update(schema.messages).set({ status: "cancelled" }).where(and(eq(schema.messages.companyId, companyId), eq(schema.messages.status, "draft")));
  for (const r of rows) {
    await db.insert(schema.messages).values({
      companyId, proposalId: proposal.id, contactId: r.contactId, channel: r.channel, language: ctx.company.language,
      subject: r.subject ?? undefined, body: r.body, toAddress: r.toAddress ?? undefined, contentHash: hash(`${companyId}|${r.channel}|${r.body}`), generatedBy,
    });
  }
  const [c] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyId));
  if (c && ["new_lead", "researched", "qualified", "contact_identified"].includes(c.stage)) {
    await db.update(schema.companies).set({ stage: "proposal_ready", updatedAt: new Date() }).where(eq(schema.companies.id, companyId));
  }
  await logActivity(db, { companyId, type: "proposal", body: `Propuesta generada (${generatedBy}): ${p.service} · ${p.priceMin}–${p.priceMax} ${p.currency}` });
  return { proposal, aiNote };
}

export type SendCheck = { ok: true } | { ok: false; reason: string };

/** Every guard that must pass before any outbound message (any channel). */
export async function canSend(db: DB, messageId: string): Promise<SendCheck> {
  const [m] = await db.select().from(schema.messages).where(eq(schema.messages.id, messageId));
  if (!m) return { ok: false, reason: "Mensaje no encontrado" };
  if (m.status !== "approved") return { ok: false, reason: "El mensaje debe estar aprobado antes de enviarse." };
  const [c] = await db.select().from(schema.companies).where(eq(schema.companies.id, m.companyId));
  if (!c) return { ok: false, reason: "Empresa no encontrada" };
  if (c.doNotContact) return { ok: false, reason: `No contactar: ${c.doNotContactReason ?? "solicitud registrada"}` };
  if (m.toAddress) {
    const addr = m.toAddress.toLowerCase();
    const domain = addr.includes("@") ? addr.split("@")[1] : null;
    const sup = await db
      .select()
      .from(schema.suppressions)
      .where(or(and(eq(schema.suppressions.kind, "email"), eq(schema.suppressions.value, addr)), domain ? and(eq(schema.suppressions.kind, "domain"), eq(schema.suppressions.value, domain)) : undefined, and(eq(schema.suppressions.kind, "phone"), eq(schema.suppressions.value, addr))));
    if (sup.length) return { ok: false, reason: `Destinatario en lista de supresión (${sup[0].reason}).` };
  }
  // Duplicate protection: identical content already sent, or same channel sent to this company within 3 days.
  const [dup] = await db.select({ id: schema.messages.id }).from(schema.messages).where(and(eq(schema.messages.contentHash, m.contentHash), eq(schema.messages.status, "sent"), ne(schema.messages.id, m.id)));
  if (dup) return { ok: false, reason: "Este mismo mensaje ya se envió." };
  const recentChannel = m.channel === "followup" ? "email" : m.channel;
  const [recent] = await db
    .select({ id: schema.messages.id })
    .from(schema.messages)
    .where(and(eq(schema.messages.companyId, m.companyId), eq(schema.messages.status, "sent"), or(eq(schema.messages.channel, recentChannel), eq(schema.messages.channel, m.channel)), gte(schema.messages.sentAt, new Date(Date.now() - 3 * 86400_000))));
  if (recent) return { ok: false, reason: "Ya se contactó por este canal en los últimos 3 días." };
  return { ok: true };
}

export async function markSent(db: DB, messageId: string, via: string, externalId?: string) {
  const [m] = await db.update(schema.messages).set({ status: "sent", sentAt: new Date(), sentVia: via, externalId, updatedAt: new Date() }).where(eq(schema.messages.id, messageId)).returning();
  const type = m.channel === "whatsapp" ? "whatsapp_sent" : m.channel === "linkedin" ? "linkedin_sent" : "email_sent";
  await logActivity(db, { companyId: m.companyId, contactId: m.contactId, type, channel: m.channel, direction: "out", subject: m.subject, body: m.body, meta: { via, to: m.toAddress }, externalId: `msg:${m.id}` });
  const [c] = await db.select().from(schema.companies).where(eq(schema.companies.id, m.companyId));
  const followAt = new Date(Date.now() + 4 * 86400_000);
  await db
    .update(schema.companies)
    .set({ lastContactAt: new Date(), stage: c && ["won", "lost", "negotiation", "meeting_scheduled"].includes(c.stage) ? c.stage : m.channel === "followup" ? "follow_up" : "contacted", nextAction: "Seguimiento si no responde", nextActionAt: followAt, updatedAt: new Date() })
    .where(eq(schema.companies.id, m.companyId));
  await db.insert(schema.tasks).values({ companyId: m.companyId, title: `Seguimiento: ${m.channel}`, kind: "follow_up", dueAt: followAt });
  return m;
}

/** Email delivery via SMTP — only ever called from an explicit user click on an approved message. */
export async function sendEmail(db: DB, messageId: string) {
  const check = await canSend(db, messageId);
  if (!check.ok) throw new Error(check.reason);
  const [m] = await db.select().from(schema.messages).where(eq(schema.messages.id, messageId));
  if (!m.toAddress || !m.toAddress.includes("@")) throw new Error("El mensaje no tiene correo de destino.");
  const [contact] = m.contactId ? await db.select().from(schema.contacts).where(eq(schema.contacts.id, m.contactId)) : [];
  if (contact?.emailStatus === "invalid") throw new Error("El correo de destino está marcado como inválido.");
  if (!process.env.SMTP_HOST) throw new Error("SMTP no configurado. Copia el mensaje y envíalo desde tu correo, o configúralo (ver README). También puedes enviarlo por Sellbird.");
  const nodemailer = await import("nodemailer");
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  const info = await transport.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: m.toAddress, subject: m.subject ?? "", text: m.body });
  return markSent(db, messageId, "smtp", info.messageId);
}

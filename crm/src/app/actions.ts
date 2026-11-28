"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { and, eq, inArray, isNotNull, notExists, sql } from "drizzle-orm";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { STAGES, type Stage } from "@/lib/db/schema";
import { ownedCompany, upsertCompany, rescore, logActivity } from "@/lib/companies";
import { analyzeCompanyWebsite, enrichContacts } from "@/lib/analysis/pipeline";
import { generateOutreach, sendEmail, markSent, canSend } from "@/lib/outreach/service";
import { createDemo, screenshotDemo } from "@/lib/demos/service";
import { discoverOsm, type DiscoveredBusiness } from "@/lib/discovery/osm";
import { optOut, SyncBatch, applySyncBatch } from "@/lib/sellbird/sync";
import { OverturePlace } from "@/lib/discovery/overture";
import { applyOverturePlaces } from "@/lib/discovery/overture-import";
import { deletableNoContactWhere } from "@/lib/prospects";
import { createHash } from "node:crypto";

type Result = { ok: true; message?: string } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof z.ZodError ? e.issues.map((i) => i.message).join(", ") : (e as Error).message });

async function ctx() {
  const user = await requireUser();
  const db = await getDb();
  return { user, db };
}

async function owned(companyId: string) {
  const { user, db } = await ctx();
  const c = await ownedCompany(db, user.uid, z.uuid().parse(companyId));
  if (!c) throw new Error("No encontrado");
  return { user, db, company: c };
}

async function audit(actor: string, action: string, entity: string, entityId: string, meta?: Record<string, unknown>) {
  const db = await getDb();
  await db.insert(schema.auditLog).values({ actor, action, entity, entityId, meta });
}

// ── Companies ──────────────────────────────────────────────

const CompanyForm = z.object({
  name: z.string().trim().min(1, "Nombre requerido").max(200),
  country: z.string().trim().max(100).optional(),
  city: z.string().trim().max(120).optional(),
  address: z.string().trim().max(300).optional(),
  sector: z.string().trim().max(120).optional(),
  industryKey: z.string().trim().max(40).optional(),
  website: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.union([z.literal(""), z.email().max(200)]).optional(),
  description: z.string().trim().max(2000).optional(),
  language: z.string().trim().max(5).optional(),
  employees: z.coerce.number().int().min(0).max(1_000_000).optional().or(z.literal("").transform(() => undefined)),
  estimatedValue: z.coerce.number().int().min(0).max(100_000_000).optional().or(z.literal("").transform(() => undefined)),
  currency: z.string().trim().max(3).optional(),
  serviceOffered: z.string().trim().max(500).optional(),
  assignee: z.string().trim().max(100).optional(),
  nextAction: z.string().trim().max(300).optional(),
  nextActionAt: z.string().optional(),
  lostReason: z.string().trim().max(500).optional(),
  wonValue: z.coerce.number().int().min(0).optional().or(z.literal("").transform(() => undefined)),
  websiteStatus: z.enum(["none", "outdated", "poor", "ok", "unknown"]).optional(),
});

const formObj = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]));

export async function createCompany(_: unknown, fd: FormData): Promise<Result> {
  try {
    const { user, db } = await ctx();
    const data = CompanyForm.parse(formObj(fd));
    const { company, created } = await upsertCompany(db, user.uid, { ...data, email: data.email || undefined, nextActionAt: undefined, source: "manual" });
    await rescore(db, company.id);
    revalidatePath("/prospects");
    if (!created) return { ok: true, message: `Ya existía: se actualizó "${company.name}" (posible duplicado).` };
    redirect(`/companies/${company.id}`);
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    return fail(e);
  }
}

export async function updateCompany(companyId: string, _: unknown, fd: FormData): Promise<Result> {
  try {
    const { db, user, company } = await owned(companyId);
    const data = CompanyForm.partial().parse(formObj(fd));
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    for (const [k, v] of Object.entries(data)) patch[k] = v === "" ? null : v;
    if ("nextActionAt" in data) patch.nextActionAt = data.nextActionAt ? new Date(data.nextActionAt) : null;
    if ("website" in data) {
      const { domainOf } = await import("@/lib/dedupe");
      patch.domain = domainOf(data.website);
    }
    await db.update(schema.companies).set(patch).where(eq(schema.companies.id, company.id));
    await rescore(db, company.id);
    await audit(user.email, "update", "company", company.id, { fields: Object.keys(data) });
    revalidatePath(`/companies/${company.id}`);
    return { ok: true, message: "Guardado" };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteCompanies(ids: string[]): Promise<Result> {
  try {
    const { db, user } = await ctx();
    const valid = z.array(z.uuid()).max(500).parse(ids);
    const rows = await db.select({ id: schema.companies.id, name: schema.companies.name }).from(schema.companies).where(and(eq(schema.companies.ownerId, user.uid), inArray(schema.companies.id, valid)));
    if (!rows.length) return { ok: false, error: "Nada que eliminar" };
    await db.delete(schema.companies).where(inArray(schema.companies.id, rows.map((r) => r.id)));
    await audit(user.email, "delete", "company", rows.map((r) => r.id).join(","), { names: rows.map((r) => r.name) });
    revalidatePath("/prospects");
    return { ok: true, message: `${rows.length} eliminadas` };
  } catch (e) {
    return fail(e);
  }
}

/** Deletes every early-stage company with no way to reach it. `expected` must match the count the user confirmed. */
export async function deleteWithoutContact(expected: number): Promise<Result> {
  try {
    const { db, user } = await ctx();
    if (user.role !== "owner") throw new Error("Solo el propietario puede eliminar en bloque.");
    const where = deletableNoContactWhere(db, user.uid);
    const rows = await db.select({ id: schema.companies.id, name: schema.companies.name }).from(schema.companies).where(where);
    if (!rows.length) return { ok: false, error: "No hay empresas sin contacto que eliminar." };
    if (rows.length !== expected) return { ok: false, error: `Ahora son ${rows.length}, no ${expected}. Recarga la página y vuelve a confirmar.` };
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      await db.delete(schema.companies).where(inArray(schema.companies.id, chunk.map((r) => r.id)));
      await audit(user.email, "delete_no_contact", "company", chunk.map((r) => r.id).join(","), { names: chunk.map((r) => r.name) });
    }
    revalidatePath("/prospects");
    revalidatePath("/");
    return { ok: true, message: `${rows.length} empresas sin contacto eliminadas` };
  } catch (e) {
    return fail(e);
  }
}

export async function moveStage(companyId: string, stage: Stage, lostReason?: string): Promise<Result> {
  try {
    const { db, user, company } = await owned(companyId);
    z.enum(STAGES).parse(stage);
    if (stage === company.stage) return { ok: true };
    if (stage === "lost" && !lostReason?.trim() && !company.lostReason) return { ok: false, error: "Indica el motivo de pérdida." };
    await db.update(schema.companies).set({ stage, lostReason: stage === "lost" ? (lostReason?.trim() || company.lostReason) : company.lostReason, updatedAt: new Date() }).where(eq(schema.companies.id, company.id));
    await logActivity(db, { companyId: company.id, type: "stage_change", body: `${company.stage} → ${stage}${lostReason ? ` (${lostReason})` : ""}`, meta: { from: company.stage, to: stage, by: user.email } });
    revalidatePath("/pipeline");
    revalidatePath(`/companies/${company.id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function bulkStage(ids: string[], stage: Stage): Promise<Result> {
  for (const id of z.array(z.uuid()).max(500).parse(ids)) {
    const r = await moveStage(id, stage, stage === "lost" ? "Descartado en lote" : undefined);
    if (!r.ok) return r;
  }
  revalidatePath("/prospects");
  return { ok: true, message: `${ids.length} movidas` };
}

export async function markDoNotContact(companyId: string, reason: string): Promise<Result> {
  try {
    const { db, user, company } = await owned(companyId);
    const email = (await db.select({ email: schema.contacts.email }).from(schema.contacts).where(eq(schema.contacts.companyId, company.id))).map((r) => r.email).filter(Boolean);
    await optOut(db, company.id, null, reason.trim() || "Solicitud de no contacto");
    for (const e of email) await db.insert(schema.suppressions).values({ kind: "email", value: e!.toLowerCase(), reason: "no_contact", source: "crm" }).onConflictDoNothing();
    if (company.phone) await db.insert(schema.suppressions).values({ kind: "phone", value: company.phone, reason: "no_contact", source: "crm" }).onConflictDoNothing();
    await audit(user.email, "do_not_contact", "company", company.id, { reason });
    revalidatePath(`/companies/${company.id}`);
    return { ok: true, message: "Marcada como no contactar. Borradores cancelados." };
  } catch (e) {
    return fail(e);
  }
}

// ── Notes, tasks, contacts ─────────────────────────────────

export async function addNote(companyId: string, _: unknown, fd: FormData): Promise<Result> {
  try {
    const { db, company } = await owned(companyId);
    const body = z.string().trim().min(1).max(5000).parse(fd.get("body"));
    const type = z.enum(["note", "call", "meeting", "email_received", "whatsapp_received"]).catch("note").parse(fd.get("type"));
    await logActivity(db, { companyId: company.id, type: type === "whatsapp_received" ? "email_received" : type, channel: type === "whatsapp_received" ? "whatsapp" : undefined, direction: type.endsWith("received") ? "in" : undefined, body });
    if (type.endsWith("received")) {
      const { advanceStage } = await import("@/lib/sellbird/sync");
      await advanceStage(db, company.id, "follow_up", "manual");
      await db.update(schema.tasks).set({ status: "done", completedAt: new Date() }).where(and(eq(schema.tasks.companyId, company.id), eq(schema.tasks.status, "open"), eq(schema.tasks.kind, "follow_up")));
    }
    revalidatePath(`/companies/${company.id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function addTask(companyId: string, _: unknown, fd: FormData): Promise<Result> {
  try {
    const { db, company } = await owned(companyId);
    const title = z.string().trim().min(1).max(300).parse(fd.get("title"));
    const kind = z.enum(["follow_up", "meeting", "call", "proposal", "research", "other"]).catch("follow_up").parse(fd.get("kind"));
    const due = String(fd.get("dueAt") ?? "");
    await db.insert(schema.tasks).values({ companyId: company.id, title, kind, dueAt: due ? new Date(due) : null });
    if (kind === "meeting") {
      const { advanceStage } = await import("@/lib/sellbird/sync");
      await advanceStage(db, company.id, "meeting_scheduled", "manual");
    }
    revalidatePath(`/companies/${company.id}`);
    revalidatePath("/follow-ups");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function completeTask(taskId: string): Promise<Result> {
  try {
    const { db, user } = await ctx();
    const [t] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, z.uuid().parse(taskId)));
    if (!t || !(await ownedCompany(db, user.uid, t.companyId))) return { ok: false, error: "No encontrado" };
    await db.update(schema.tasks).set({ status: "done", completedAt: new Date() }).where(eq(schema.tasks.id, t.id));
    revalidatePath("/follow-ups");
    revalidatePath(`/companies/${t.companyId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function addContact(companyId: string, _: unknown, fd: FormData): Promise<Result> {
  try {
    const { db, company } = await owned(companyId);
    const d = z
      .object({
        name: z.string().trim().max(200).optional(),
        title: z.string().trim().max(200).optional(),
        email: z.union([z.literal(""), z.email()]).optional(),
        phone: z.string().trim().max(40).optional(),
        linkedin: z.union([z.literal(""), z.url()]).optional(),
        sourceUrl: z.union([z.literal(""), z.url()]).optional(),
      })
      .parse(formObj(fd));
    if (!d.name && !d.email && !d.phone) return { ok: false, error: "Añade al menos nombre, correo o teléfono." };
    await db.insert(schema.contacts).values({ companyId: company.id, name: d.name || null, title: d.title || null, email: d.email?.toLowerCase() || null, phone: d.phone || null, linkedin: d.linkedin || null, sourceUrl: d.sourceUrl || null, sourceLabel: "Añadido manualmente", emailStatus: "unverified", isPrimary: true });
    await rescore(db, company.id);
    revalidatePath(`/companies/${company.id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ── Research, outreach, demos ─────────────────────────────

export async function analyzeWebsite(companyId: string): Promise<Result> {
  try {
    const { db, company } = await owned(companyId);
    const r = await analyzeCompanyWebsite(db, company.id);
    revalidatePath(`/companies/${company.id}`);
    if ("skipped" in r) return { ok: false, error: `${r.skipped}. Añade la URL o márcala como "sin web" verificada.` };
    return { ok: true, message: `Análisis listo: ${r.audit.issues.length} problemas · score ${r.score?.total}` };
  } catch (e) {
    return fail(e);
  }
}

export async function verifyNoWebsite(companyId: string, evidence: string): Promise<Result> {
  try {
    const { db, company } = await owned(companyId);
    await db.update(schema.companies).set({ websiteStatus: "none", website: null, domain: null }).where(eq(schema.companies.id, company.id));
    await db.insert(schema.signals).values({ companyId: company.id, code: "NO_WEBSITE_VERIFIED", label: "Sin web verificada manualmente", value: evidence.slice(0, 500), kind: "need", source: "manual" }).onConflictDoNothing();
    await db.insert(schema.facts).values({ companyId: company.id, field: "website", value: evidence.slice(0, 500) || "Verificado manualmente", status: "unavailable", sourceLabel: "Verificación manual" });
    await rescore(db, company.id);
    revalidatePath(`/companies/${company.id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function generateProposal(companyId: string, useAi: boolean): Promise<Result> {
  try {
    const { db, company } = await owned(companyId);
    if (company.doNotContact) return { ok: false, error: "Empresa marcada como no contactar." };
    const r = await generateOutreach(db, company.id, { useAi });
    revalidatePath(`/companies/${company.id}`);
    revalidatePath("/outreach");
    return { ok: true, message: r.aiNote ? `Generado con plantilla (IA no disponible: ${r.aiNote})` : "Propuesta y mensajes generados" };
  } catch (e) {
    return fail(e);
  }
}

async function ownedMessage(messageId: string) {
  const { db, user } = await ctx();
  const [m] = await db.select().from(schema.messages).where(eq(schema.messages.id, z.uuid().parse(messageId)));
  if (!m || !(await ownedCompany(db, user.uid, m.companyId))) throw new Error("No encontrado");
  return { db, user, m };
}

export async function saveMessage(messageId: string, subject: string | null, body: string, toAddress: string | null): Promise<Result> {
  try {
    const { db, m } = await ownedMessage(messageId);
    if (m.status === "sent") return { ok: false, error: "Ya enviado: no se puede editar." };
    const b = z.string().trim().min(1).max(10000).parse(body);
    await db.update(schema.messages).set({ subject: subject?.slice(0, 300) ?? null, body: b, toAddress: toAddress?.trim().slice(0, 200) || null, status: "draft", approvedAt: null, contentHash: createHash("sha256").update(`${m.companyId}|${m.channel}|${b}`).digest("hex").slice(0, 32), updatedAt: new Date() }).where(eq(schema.messages.id, m.id));
    revalidatePath("/outreach");
    return { ok: true, message: "Guardado (vuelve a aprobar)" };
  } catch (e) {
    return fail(e);
  }
}

export async function approveMessage(messageId: string, approve: boolean): Promise<Result> {
  try {
    const { db, user, m } = await ownedMessage(messageId);
    if (m.status === "sent") return { ok: false, error: "Ya enviado" };
    await db.update(schema.messages).set({ status: approve ? "approved" : "cancelled", approvedAt: approve ? new Date() : null, updatedAt: new Date() }).where(eq(schema.messages.id, m.id));
    await audit(user.email, approve ? "approve_message" : "discard_message", "message", m.id);
    revalidatePath("/outreach");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Explicit user click. Email goes via SMTP; WhatsApp/LinkedIn are sent by the user, then confirmed here. */
export async function sendMessage(messageId: string, mode: "smtp" | "manual"): Promise<Result> {
  try {
    const { db, user, m } = await ownedMessage(messageId);
    if (mode === "smtp") {
      await sendEmail(db, m.id);
    } else {
      const check = await canSend(db, m.id);
      if (!check.ok) return { ok: false, error: check.reason };
      await markSent(db, m.id, `${m.channel} (manual)`);
    }
    await audit(user.email, "send_message", "message", m.id, { mode, channel: m.channel });
    revalidatePath("/outreach");
    revalidatePath(`/companies/${m.companyId}`);
    return { ok: true, message: mode === "smtp" ? "Correo enviado" : "Registrado como enviado" };
  } catch (e) {
    return fail(e);
  }
}

export async function generateDemo(companyId: string): Promise<Result> {
  try {
    const { db, company } = await owned(companyId);
    const d = await createDemo(db, company.id);
    revalidatePath(`/companies/${company.id}`);
    revalidatePath("/demos");
    return { ok: true, message: `Demo creada: /d/${d.shareToken}` };
  } catch (e) {
    return fail(e);
  }
}

async function ownedDemo(demoId: string) {
  const { db, user } = await ctx();
  const [d] = await db.select().from(schema.demos).where(eq(schema.demos.id, z.uuid().parse(demoId)));
  if (!d || !(await ownedCompany(db, user.uid, d.companyId))) throw new Error("No encontrado");
  return { db, user, d };
}

export async function setDemoVisibility(demoId: string, visibility: "private" | "link"): Promise<Result> {
  try {
    const { db, user, d } = await ownedDemo(demoId);
    await db.update(schema.demos).set({ visibility: z.enum(["private", "link"]).parse(visibility), updatedAt: new Date() }).where(eq(schema.demos.id, d.id));
    await audit(user.email, "demo_visibility", "demo", d.id, { visibility });
    revalidatePath("/demos");
    revalidatePath(`/companies/${d.companyId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function captureDemo(demoId: string): Promise<Result> {
  try {
    const { db, d } = await ownedDemo(demoId);
    const h = await headers();
    const base = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
    const shots = await screenshotDemo(db, d.id, base);
    revalidatePath("/demos");
    revalidatePath(`/companies/${d.companyId}`);
    return { ok: true, message: `${shots.length} capturas guardadas` };
  } catch (e) {
    return fail(e);
  }
}

// ── Discovery ──────────────────────────────────────────────

export async function runDiscovery(input: { city: string; sectors: string[]; limit: number; web: "all" | "none" | "with"; requirePhone: boolean; requireEmail: boolean; excludeChains: boolean; excludeDuplicates: boolean; keyword: string; radiusKm: number | null }): Promise<{ ok: true; area: string; results: (DiscoveredBusiness & { duplicate: boolean })[] } | { ok: false; error: string }> {
  try {
    const { db, user } = await ctx();
    const p = z
      .object({
        city: z.string().trim().min(2).max(120),
        sectors: z.array(z.string().max(40)).min(1).max(6),
        limit: z.number().int().min(1).max(200),
        web: z.enum(["all", "none", "with"]),
        requirePhone: z.boolean(),
        requireEmail: z.boolean(),
        excludeChains: z.boolean(),
        excludeDuplicates: z.boolean(),
        keyword: z.string().trim().max(60),
        radiusKm: z.number().min(1).max(40).nullable(),
      })
      .parse(input);
    // Duplicates are only known after the CRM check, so over-fetch when they are hidden.
    const { results, area } = await discoverOsm({ city: p.city, sectorKeys: p.sectors, limit: p.excludeDuplicates ? p.limit * 2 : p.limit, web: p.web, requirePhone: p.requirePhone, requireEmail: p.requireEmail, excludeChains: p.excludeChains, keyword: p.keyword, radiusKm: p.radiusKm ?? undefined });
    const { findDuplicate } = await import("@/lib/companies");
    const out = [];
    for (const r of results) {
      const duplicate = !!(await findDuplicate(db, user.uid, { name: r.name, country: r.country, city: r.city, website: r.website, phone: r.phone }));
      if (duplicate && p.excludeDuplicates) continue;
      out.push({ ...r, duplicate });
      if (out.length >= p.limit) break;
    }
    return { ok: true, area, results: out };
  } catch (e) {
    return fail(e) as { ok: false; error: string };
  }
}

export async function importDiscovered(items: DiscoveredBusiness[], analyze: boolean): Promise<Result> {
  try {
    const { db, user } = await ctx();
    const list = z.array(z.object({ osmId: z.string(), name: z.string().max(200), sectorKey: z.string(), category: z.string(), website: z.string().nullable(), phone: z.string().nullable(), email: z.string().nullable(), address: z.string().nullable(), city: z.string().nullable(), country: z.string().nullable(), countryCode: z.string().nullable(), lat: z.number(), lon: z.number(), sourceUrl: z.string() })).max(200).parse(items);
    let created = 0;
    const ids: string[] = [];
    for (const b of list) {
      const r = await upsertCompany(
        db,
        user.uid,
        { name: b.name, city: b.city, country: b.country, countryCode: b.countryCode, address: b.address, website: b.website ?? undefined, phone: b.phone ?? undefined, email: b.email ?? undefined, industryKey: b.sectorKey, sector: b.category, source: "osm", sourceRef: b.osmId, websiteStatus: b.website ? "unknown" : "unknown" },
        { facts: [{ field: "listing", value: `${b.category}${b.website ? ` · ${b.website}` : " · sin web en OSM"}`, status: "confirmed", sourceUrl: b.sourceUrl, sourceLabel: "OpenStreetMap (ODbL)" }] },
      );
      if (r.created) created++;
      ids.push(r.company.id);
      if (r.company.email) {
        const [ex] = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(and(eq(schema.contacts.companyId, r.company.id), eq(schema.contacts.email, r.company.email.toLowerCase())));
        if (!ex) await db.insert(schema.contacts).values({ companyId: r.company.id, email: r.company.email.toLowerCase(), emailStatus: "unverified", sourceUrl: b.sourceUrl, sourceLabel: "OpenStreetMap" });
      }
      await rescore(db, r.company.id);
    }
    if (analyze) {
      for (const id of ids.slice(0, 25)) {
        try {
          await analyzeCompanyWebsite(db, id, { screenshots: false });
        } catch {
          /* keep going */
        }
      }
    }
    revalidatePath("/prospects");
    return { ok: true, message: `${created} nuevas, ${list.length - created} ya existían${analyze ? " · sitios analizados (máx. 25)" : ""}` };
  } catch (e) {
    return fail(e);
  }
}

// ── Sellbird ───────────────────────────────────────────────

export async function queueSellbirdImport(companyIds: string[]): Promise<Result> {
  try {
    const { db, user } = await ctx();
    const ids = z.array(z.uuid()).max(500).parse(companyIds);
    const rows = await db
      .select({ company: schema.companies.name, dnc: schema.companies.doNotContact, email: schema.contacts.email, name: schema.contacts.name, title: schema.contacts.title, phone: schema.contacts.phone, status: schema.contacts.emailStatus })
      .from(schema.contacts)
      .innerJoin(schema.companies, eq(schema.companies.id, schema.contacts.companyId))
      .where(and(eq(schema.companies.ownerId, user.uid), inArray(schema.companies.id, ids)));
    const people = rows.filter((r) => r.email && !r.dnc && r.status !== "invalid").map((r) => ({ email: r.email, name: r.name, title: r.title, company: r.company, phone: r.phone }));
    if (!people.length) return { ok: false, error: "Ninguna de las empresas tiene un contacto con correo apto." };
    await db.insert(schema.syncCommands).values({ type: "import_people", payload: { people } });
    await audit(user.email, "queue_sellbird_import", "company", ids.join(","), { people: people.length });
    return { ok: true, message: `${people.length} contactos en cola para Sellbird. El bridge local los importará (Sellbird verifica cada correo y no envía nada sin tu aprobación).` };
  } catch (e) {
    return fail(e);
  }
}

export async function logoutAction() {
  const { logout } = await import("@/lib/auth/session");
  await logout();
  redirect("/login");
}

// ── Sellbird file import ───────────────────────────────────

/** Signed-in owner uploads the bridge's --export file: same validation and merge as the signed sync. */
export async function importSellbirdFile(raw: string): Promise<Result> {
  try {
    const { db, user } = await ctx();
    if (user.role !== "owner") throw new Error("Solo el propietario puede importar datos de Sellbird.");
    if (raw.length > 5_000_000) throw new Error("Archivo demasiado grande (máx. 5 MB).");
    let parsed: SyncBatch;
    try {
      parsed = SyncBatch.parse(JSON.parse(raw));
    } catch {
      throw new Error("El archivo no es una exportación válida de Sellbird (node bridge/sellbird-bridge.mjs --export).");
    }
    const ins = await db.insert(schema.inboundEvents).values({ id: `batch:${parsed.batchId}`, source: "upload", type: "sync" }).onConflictDoNothing().returning();
    if (!ins.length) return { ok: true, message: "Este archivo ya se había importado." };
    const stats = await applySyncBatch(db, parsed);
    await db.insert(schema.auditLog).values({ actor: user.email, action: "sellbird_import", meta: stats });
    revalidatePath("/");
    revalidatePath("/prospects");
    return { ok: true, message: `Importado: ${stats.companies} empresas, ${stats.contacts} contactos, ${stats.signals} señales.` };
  } catch (e) {
    return fail(e);
  }
}

// ── Overture Maps file import ──────────────────────────────

/**
 * One chunk of an Overture export (the client splits the file so each call fits the
 * serverless time limit). Merges into existing companies — by domain, phone, or same
 * name in the same city — and only fills fields that are empty; never overwrites.
 */
export async function importOvertureChunk(input: { release: string; area: string; places: OverturePlace[] }): Promise<{ ok: true; created: number; merged: number } | { ok: false; error: string }> {
  try {
    const { db, user } = await ctx();
    if (user.role !== "owner") throw new Error("Solo el propietario puede importar datos de Overture.");
    const p = z.object({ release: z.string().max(40), area: z.string().max(200), places: z.array(OverturePlace).max(100) }).parse(input);
    const { created, merged } = await applyOverturePlaces(db, user.uid, p.release, p.places);
    revalidatePath("/prospects");
    return { ok: true, created, merged };
  } catch (e) {
    return fail(e) as { ok: false; error: string };
  }
}

/** Audit entry once the whole file went through. */
export async function finishOvertureImport(input: { batchId: string; release: string; area: string; created: number; merged: number }): Promise<Result> {
  try {
    const { db, user } = await ctx();
    if (user.role !== "owner") throw new Error("Solo el propietario puede importar datos de Overture.");
    const p = z.object({ batchId: z.string().max(80), release: z.string().max(40), area: z.string().max(200), created: z.number().int(), merged: z.number().int() }).parse(input);
    await db.insert(schema.auditLog).values({ actor: user.email, action: "overture_import", meta: p });
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ── Bulk website analysis ──────────────────────────────────

/**
 * Analyzes a small batch of sites that have never been audited (or the given ids),
 * so one call fits the serverless time limit; the client loops until `remaining` is 0.
 */
export async function analyzePending(ids?: string[]): Promise<{ ok: true; done: number; failed: number; remaining: number } | { ok: false; error: string }> {
  try {
    const { db, user } = await ctx();
    const only = ids ? z.array(z.uuid()).max(500).parse(ids) : null;
    const pendingWhere = and(
      eq(schema.companies.ownerId, user.uid),
      isNotNull(schema.companies.website),
      notExists(db.select({ x: schema.siteAudits.id }).from(schema.siteAudits).where(eq(schema.siteAudits.companyId, schema.companies.id))),
      only ? inArray(schema.companies.id, only.length ? only : ["00000000-0000-0000-0000-000000000000"]) : undefined,
    );
    const BATCH = 6;
    const batch = await db.select({ id: schema.companies.id }).from(schema.companies).where(pendingWhere).limit(BATCH);
    let done = 0;
    let failed = 0;
    // Three at a time: polite to the sites, and well inside the function time limit.
    for (let i = 0; i < batch.length; i += 3) {
      const res = await Promise.allSettled(batch.slice(i, i + 3).map((c) => analyzeCompanyWebsite(db, c.id, { screenshots: false })));
      for (const r of res) if (r.status === "fulfilled") done++; else failed++;
    }
    // auditWebsite records failures as an audit too, so a broken site is not retried forever.
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.companies).where(pendingWhere);
    if (only) for (const id of only) await rescore(db, id).catch(() => null);
    revalidatePath("/prospects");
    return { ok: true, done, failed, remaining: n };
  } catch (e) {
    return fail(e) as { ok: false; error: string };
  }
}

// ── Bulk contact search ────────────────────────────────────

const contactSearched = (db: Awaited<ReturnType<typeof getDb>>) =>
  notExists(db.select({ x: schema.facts.id }).from(schema.facts).where(and(eq(schema.facts.companyId, schema.companies.id), eq(schema.facts.field, "contact_search"))));

/** Looks for contacts on the sites of companies never searched (or the given ids), one small batch per call. */
export async function findContactsPending(ids?: string[]): Promise<{ ok: true; done: number; failed: number; remaining: number; added: number } | { ok: false; error: string }> {
  try {
    const { db, user } = await ctx();
    const only = ids ? z.array(z.uuid()).max(500).parse(ids) : null;
    const where = and(
      eq(schema.companies.ownerId, user.uid),
      isNotNull(schema.companies.website),
      eq(schema.companies.doNotContact, false),
      contactSearched(db),
      only ? inArray(schema.companies.id, only.length ? only : ["00000000-0000-0000-0000-000000000000"]) : undefined,
    );
    const batch = await db.select({ id: schema.companies.id }).from(schema.companies).where(where).limit(5);
    let done = 0;
    let failed = 0;
    let added = 0;
    for (let i = 0; i < batch.length; i += 3) {
      const res = await Promise.allSettled(batch.slice(i, i + 3).map((c) => enrichContacts(db, c.id)));
      for (const r of res) if (r.status === "fulfilled") { done++; added += r.value.added; } else failed++;
    }
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.companies).where(where);
    revalidatePath("/prospects");
    return { ok: true, done, failed, added, remaining: n };
  } catch (e) {
    return fail(e) as { ok: false; error: string };
  }
}

export async function findContactsFor(companyId: string): Promise<Result> {
  try {
    const { db, company } = await owned(companyId);
    const r = await enrichContacts(db, company.id);
    revalidatePath(`/companies/${company.id}`);
    if ("skipped" in r) return { ok: false, error: "Esta empresa no tiene sitio web registrado." };
    if (r.error) return { ok: false, error: r.error };
    return { ok: true, message: `${r.added} contactos nuevos, ${r.updated} completados` };
  } catch (e) {
    return fail(e);
  }
}

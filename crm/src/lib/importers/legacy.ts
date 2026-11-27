/**
 * Imports the research produced before the CRM existed (../negocios.csv,
 * ../research.json, ../entrega.json, ../investigacion/**) so that history,
 * sources and "do not resend" flags carry over. Idempotent: re-running merges.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { upsertCompany, logActivity, rescore, type FactInput } from "@/lib/companies";
import type { Stage } from "@/lib/db/schema";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const NOT_FOUND = /^(no encontrado|n\/d|none|)$/i;
const val = (v: unknown) => (typeof v === "string" && !NOT_FOUND.test(v.trim()) ? v.trim() : typeof v === "number" ? String(v) : null);

const LANG: [RegExp, string][] = [
  [/portugu/i, "pt"],
  [/ingl|english/i, "en"],
  [/espa/i, "es"],
  [/franc/i, "fr"],
  [/alem|german/i, "de"],
  [/neerl|holand|dutch/i, "nl"],
  [/ital/i, "it"],
];
const langOf = (s?: string) => LANG.find(([r]) => s && r.test(s))?.[1];

const RECENT = /(hace (un|una|\d+) (d[ií]a|semana|mes)|reciente|this month|last month|weeks? ago|days? ago|del mismo mes|publicaci[oó]n propia del \d)/i;

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const [head, ...rest] = rows;
  return rest.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

const money = (s?: string) => {
  const n = Number((s ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

export type ImportReport = { companies: number; created: number; activities: number; demos: number; messages: number; warnings: string[] };

export async function importLegacy(db: DB, ownerId: string, root: string, crmRoot: string): Promise<ImportReport> {
  const report: ImportReport = { companies: 0, created: 0, activities: 0, demos: 0, messages: 0, warnings: [] };
  const read = (p: string): Json | null => {
    const f = path.join(root, p);
    return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
  };
  const byName = new Map<string, string>(); // lowercase name -> company id
  const byRef = new Map<string, string>(); // legacy id -> company id

  async function save(
    ref: string | null,
    data: Parameters<typeof upsertCompany>[2],
    facts: FactInput[],
    extra: { signals?: { code: string; label: string; value?: string; kind: string; evidenceUrl?: string | null }[] } = {},
  ) {
    const createdAt = data.researchedAt ?? (facts[0]?.observedAt);
    const { company, created } = await upsertCompany(db, ownerId, { source: "legacy", ...(createdAt ? { createdAt } : {}), ...data }, { facts });
    report.companies++;
    if (created) report.created++;
    byName.set(company.name.toLowerCase(), company.id);
    if (ref) byRef.set(ref, company.id);
    for (const s of extra.signals ?? []) {
      await db
        .insert(schema.signals)
        .values({ companyId: company.id, source: "legacy-research", ...s })
        .onConflictDoNothing();
    }
    return company;
  }

  // ── 1. Armenia batch: negocios.csv + research.json + entrega.json ──
  const csvPath = path.join(root, "negocios.csv");
  const research = read("research.json") ?? {};
  const entrega: Json[] = (read("entrega.json") as Json[] | null) ?? [];
  if (fs.existsSync(csvPath)) {
    const rows = parseCsv(fs.readFileSync(csvPath, "utf8")).filter((r) => /^\d+$/.test(r["Orden"]) && r["Sector"] && r["Fuente principal"]);
    for (const r of rows) {
      const name = r["Negocio"];
      const rec: Json = research[name] ?? {};
      const webText = r["Estado web / verificación"] ?? "";
      const absent = /no localizado/i.test(webText);
      const domainMatch = webText.match(/\b([a-z0-9-]+\.(?:com|co|net|org|com\.co)(?:\.[a-z]{2})?)\b/i);
      const social = val(rec.social);
      const observedAt = new Date("2026-11-14T12:00:00Z");
      const facts: FactInput[] = [
        { field: "website", value: webText, status: absent ? "unavailable" : "estimated", sourceLabel: "Investigación por nombre (Maps y búsqueda)", observedAt },
        { field: "monthly_revenue_cop", value: `${r["Ingreso mín. COP"]} – ${r["Ingreso máx. COP"]} (${r["Lectura del umbral"]})`, status: "estimated", sourceLabel: "Escenario supuesto: ticket × volumen", observedAt },
        { field: "commercial_signal", value: r["Señal comercial publicada"], status: "confirmed", sourceUrl: r["Fuente principal"], sourceLabel: "Fuente principal", observedAt },
      ];
      for (const s of (rec.sources ?? []) as Json[]) facts.push({ field: "source", value: s.status ?? s.label, status: "confirmed", sourceUrl: s.url, sourceLabel: s.label, observedAt });
      for (const p of (rec.pending ?? []) as string[]) facts.push({ field: "pending", value: p, status: "unavailable", observedAt });
      const pMin = money(r["Propuesta mínima COP"]);
      const pMax = money(r["Propuesta máxima COP"]);
      const company = await save(
        `AXM-${r["Orden"].padStart(2, "0")}`,
        {
          name,
          country: "Colombia",
          countryCode: "CO",
          city: "Armenia, Quindío",
          address: r["Dirección (Armenia, Quindío)"],
          sector: r["Sector"],
          website: !absent && domainMatch ? `https://${domainMatch[1]}` : undefined,
          websiteStatus: absent ? "none" : /básica|desactualizad/i.test(webText) ? "poor" : "unknown",
          phone: val(rec.phone) ?? undefined,
          instagram: social && /instagram/.test(social) ? social : undefined,
          facebook: social && /facebook/.test(social) ? social : undefined,
          mapsUrl: val(rec.map) ?? r["Mapa para validar"],
          language: "es",
          currency: "COP",
          estimatedValue: pMin && pMax ? Math.round((pMin + pMax) / 2) : pMin ?? undefined,
          serviceOffered: r["Oportunidad comercial y sitio a ofrecer"],
          sourceRef: `AXM-${r["Orden"].padStart(2, "0")}`,
          research: {
            opportunities: [r["Oportunidad comercial y sitio a ofrecer"]],
            recommendedService: r["Oportunidad comercial y sitio a ofrecer"],
            summary: `${r["Sector"]} en Armenia. ${r["Señal comercial publicada"]}.`,
          },
          researchedAt: observedAt,
          stage: "researched",
        },
        facts,
        { signals: absent ? [{ code: "NO_WEBSITE_VERIFIED", label: "Sin web oficial tras búsqueda por nombre", value: webText, kind: "need" }] : [] },
      );
      // Legacy demo + captures
      const e = entrega.find((x) => x.nombre === name);
      if (e?.demo) {
        const slug = String(e.demo).split("/").filter(Boolean).pop()!;
        const capDir = String(e.capturas ?? "").replace(/^capturas\//, "").replace(/\/$/, "");
        const capPath = path.join(crmRoot, "public", "legacy-captures", capDir);
        const shots = fs.existsSync(capPath)
          ? fs.readdirSync(capPath).filter((f) => f.endsWith(".jpg")).sort().map((f) => ({ label: f.replace(/\.jpg$/, "").replace(/_/g, " "), url: `/legacy-captures/${capDir}/${f}` }))
          : [];
        const [existing] = await db.select().from(schema.demos).where(and(eq(schema.demos.companyId, company.id), eq(schema.demos.legacyPath, slug)));
        if (!existing) {
          await db.insert(schema.demos).values({ companyId: company.id, template: "legacy", legacyPath: slug, shareToken: randomBytes(18).toString("base64url"), screenshots: shots });
          report.demos++;
        }
      }
    }
  }

  // ── 2. Global batch ──
  const global = read("investigacion/global-2026-11-23/prospectos.json");
  for (const p of (global?.prospectos ?? []) as Json[]) {
    const observedAt = new Date(`${p.fecha_consulta ?? "2026-11-23"}T12:00:00Z`);
    const facts: FactInput[] = [
      { field: "website", value: p.estado_web, status: p.categoria === "A" ? "unavailable" : "confirmed", sourceLabel: "Maps + Google Search", observedAt },
      { field: "capacity", value: `${p.capacidad}: ${p.justificacion_capacidad}`, status: "estimated", sourceLabel: "Estimación a partir de evidencia pública", observedAt },
      { field: "commercial_evidence", value: p.evidencia_comercial, status: "confirmed", sourceLabel: "Evidencia pública observada", observedAt },
      { field: "pending", value: p.pendiente, status: "unavailable", observedAt },
    ];
    for (const s of (p.fuentes ?? []) as Json[]) facts.push({ field: "source", value: s.dato, status: "confirmed", sourceUrl: s.url, sourceLabel: s.tipo, observedAt });
    const sigs = [];
    if (p.categoria === "A") sigs.push({ code: "NO_WEBSITE_VERIFIED", label: "Sin web oficial tras Maps + búsqueda", value: p.estado_web, kind: "need" });
    if (RECENT.test(`${p.actividad} ${p.evidencia_comercial}`)) sigs.push({ code: "RECENT_REVIEWS", label: "Actividad reciente observada", value: p.actividad, kind: "growth" });
    const web = val(p.sitio_web);
    const company = await save(
      p.id,
      {
        name: p.nombre,
        country: p.pais,
        city: p.ciudad,
        region: p.region,
        address: val(p.direccion) ?? undefined,
        sector: p.sector,
        website: web ?? undefined,
        websiteStatus: p.categoria === "A" ? "none" : web ? "unknown" : "unknown",
        phone: val(p.telefono) ?? undefined,
        email: val(p.correo) ?? undefined,
        instagram: val(p.instagram) ?? undefined,
        facebook: val(p.facebook) ?? undefined,
        mapsUrl: p.maps,
        rating: typeof p.calificacion === "number" ? p.calificacion : undefined,
        reviewsCount: typeof p.resenas === "number" ? p.resenas : undefined,
        sizeEstimate: val(p.tamano) ?? undefined,
        language: langOf(p.idioma),
        sourceRef: p.id,
        nextAction: p.siguiente_paso,
        serviceOffered: p.web_ofrecida,
        research: {
          whyNeedsWebsite: p.por_que,
          problems: [p.problema].filter(Boolean),
          opportunities: [p.oportunidad].filter(Boolean),
          recommendedService: p.web_ofrecida,
          pitch: p.argumento,
          nextAction: p.siguiente_paso,
        },
        researchedAt: observedAt,
        stage: "qualified",
      },
      facts,
      { signals: sigs },
    );
    if (val(p.correo)) await ensureContact(db, company.id, { email: p.correo, emailStatus: "unverified", sourceLabel: "Correo público", phone: val(p.telefono) });
    if (p.mensaje && p.estado_contacto === "No contactado") {
      await draftMessage(db, company.id, { channel: /whatsapp/i.test(p.canal_sugerido ?? "") ? "whatsapp" : "email", language: langOf(p.idioma) ?? "en", body: p.mensaje, toAddress: val(p.correo) });
      report.messages++;
    }
  }
  const globalReg = read("investigacion/global-2026-11-23/registro.json");
  for (const d of (globalReg?.descartados_y_pendientes ?? []) as Json[]) {
    const lost = /descartad/i.test(d.estado);
    await save(null, { name: d.nombre, country: d.pais, city: d.ciudad, mapsUrl: d.fuente, stage: lost ? "lost" : "new_lead", lostReason: lost ? `${d.estado}: ${d.motivo}` : undefined, nextAction: lost ? undefined : d.motivo }, [
      { field: "triage", value: `${d.estado}: ${d.motivo}`, status: "confirmed", sourceUrl: d.fuente, sourceLabel: "Revisión manual", observedAt: new Date("2026-11-23T12:00:00Z") },
    ]);
  }

  // ── 3. US/CA dealers ──
  const dealerFiles = ["prospectos.json", "lote2-prospectos.json", "lote3-prospectos.json"];
  for (const f of dealerFiles) {
    const d = read(`investigacion/dealers-us-ca-2026-11-24/${f}`);
    if (!d) continue;
    const observedAt = new Date(`${d.fecha ?? "2026-11-24"}T12:00:00Z`);
    for (const p of (d.prospectos ?? []) as Json[]) {
      const absent = /^A/.test(p.cat ?? "");
      const facts: FactInput[] = [
        { field: "website", value: p.finding, status: absent ? "unavailable" : "confirmed", sourceLabel: "Maps + búsqueda nominal", observedAt },
        { field: "capacity", value: p.capacity, status: "estimated", sourceLabel: "Estimación", observedAt },
        { field: "activity", value: p.evidence ?? p.activity, status: "confirmed", sourceLabel: "Google Maps", sourceUrl: p.maps, observedAt },
        { field: "pending", value: p.pending, status: "unavailable", observedAt },
        ...((p.sources ?? []) as string[]).map((u) => ({ field: "source", value: u, status: "confirmed" as const, sourceUrl: u, sourceLabel: "Directorio", observedAt })),
      ];
      const sigs = [];
      if (absent) sigs.push({ code: "NO_WEBSITE_VERIFIED", label: "Sin web verificable", value: p.finding, kind: "need" });
      if (RECENT.test(`${p.evidence ?? ""} ${p.activity ?? ""}`)) sigs.push({ code: "RECENT_REVIEWS", label: "Reseñas/compras recientes", value: p.evidence ?? p.activity, kind: "growth" });
      if (/respuesta del propietario|owner respon/i.test(`${p.activity ?? ""} ${p.evidence ?? ""}`)) sigs.push({ code: "OWNER_ACTIVE", label: "Propietario responde reseñas", kind: "growth" });
      const web = val(p.web);
      const company = await save(
        p.id,
        {
          name: p.name,
          country: p.country,
          city: p.city,
          address: p.address,
          sector: "Autos usados",
          industryKey: "dealer",
          website: web && /^https?:/.test(web) ? web : undefined,
          websiteStatus: absent ? "none" : "unknown",
          phone: p.phone,
          email: val(p.email) ?? undefined,
          instagram: val(p.ig) ?? undefined,
          facebook: val(p.fb) ?? undefined,
          mapsUrl: p.maps,
          rating: p.rating,
          reviewsCount: p.reviews,
          sizeEstimate: val(p.size) ?? undefined,
          language: "en",
          sourceRef: p.id,
          serviceOffered: p.offer,
          research: { problems: [p.finding], recommendedService: p.offer, pitch: p.pitch },
          researchedAt: observedAt,
          stage: "contact_identified",
        },
        facts,
        { signals: sigs },
      );
      if (val(p.email)) await ensureContact(db, company.id, { email: p.email, emailStatus: "unverified", sourceLabel: "Correo publicado en directorio", phone: p.phone });
    }
    for (const x of (d.descartados ?? d.descartados_o_pendientes ?? []) as Json[]) {
      const reason = x.motivo ?? x.decision ?? "";
      const lost = /excluid|descart|actualizad|cerrad/i.test(reason) || !!x.motivo;
      await save(null, { name: x.nombre ?? x.name, country: "Estados Unidos/Canadá", website: /maps/.test(x.url ?? "") ? undefined : x.url, mapsUrl: /maps/.test(x.url ?? "") ? x.url : undefined, sector: "Autos usados", industryKey: "dealer", stage: lost ? "lost" : "new_lead", lostReason: lost ? reason : undefined, nextAction: lost ? undefined : reason }, [
        { field: "triage", value: reason, status: "confirmed", sourceUrl: x.url, sourceLabel: "Revisión manual", observedAt },
      ]);
    }
  }

  // ── 4. Send history (never resend) ──
  const reg = read("investigacion/estrategia-2026-11-23/registro-envios.json");
  for (const r of (reg?.registros ?? []) as Json[]) {
    const cid = byRef.get(r.id) ?? byName.get(String(r.nombre).toLowerCase());
    if (!cid) {
      report.warnings.push(`Envío sin empresa: ${r.id} ${r.nombre}`);
      continue;
    }
    await applySendRecord(db, cid, {
      ref: r.id,
      status: r.estado,
      channel: /whatsapp/i.test(r.canal ?? "") ? "whatsapp" : /correo/i.test(r.canal ?? "") ? "email" : null,
      to: r.destinatario,
      body: r.mensaje_enviado,
      subject: null,
      at: r.fecha_envio ?? r.fecha_revision,
      detail: r.detalle,
    }, report);
  }
  const envios = read("investigacion/dealers-us-ca-2026-11-24/envios.json");
  for (const r of (envios?.registros ?? []) as Json[]) {
    const cid = byRef.get(r.id);
    if (!cid) {
      report.warnings.push(`Envío sin empresa: ${r.id}`);
      continue;
    }
    await applySendRecord(db, cid, { ref: r.id, status: r.status, channel: "email", to: r.to, body: r.body, subject: r.subject, at: r.sentAt, detail: r.evidence }, report);
  }

  for (const id of new Set([...byRef.values(), ...byName.values()])) await rescore(db, id);
  return report;
}

async function ensureContact(db: DB, companyId: string, c: { email?: string | null; emailStatus: string; sourceLabel: string; phone?: string | null; name?: string | null }) {
  const email = c.email?.trim().toLowerCase();
  if (email) {
    const [ex] = await db.select().from(schema.contacts).where(and(eq(schema.contacts.companyId, companyId), eq(schema.contacts.email, email)));
    if (ex) return ex;
  }
  const [row] = await db
    .insert(schema.contacts)
    .values({ companyId, email, emailStatus: c.emailStatus, phone: c.phone ?? undefined, name: c.name ?? undefined, sourceLabel: c.sourceLabel, isPrimary: true })
    .returning();
  return row;
}

async function draftMessage(db: DB, companyId: string, m: { channel: string; language: string; body: string; subject?: string | null; toAddress?: string | null; status?: string; sentAt?: Date | null; sentVia?: string }) {
  const contentHash = hash(`${companyId}|${m.channel}|${m.body}`);
  const [ex] = await db.select({ id: schema.messages.id }).from(schema.messages).where(eq(schema.messages.contentHash, contentHash));
  if (ex) return;
  await db.insert(schema.messages).values({
    companyId,
    channel: m.channel,
    language: m.language,
    body: m.body,
    subject: m.subject ?? undefined,
    toAddress: m.toAddress ?? undefined,
    status: m.status ?? "draft",
    sentAt: m.sentAt ?? undefined,
    sentVia: m.sentVia,
    approvedAt: m.status === "sent" ? m.sentAt ?? undefined : undefined,
    contentHash,
    generatedBy: "legacy",
  });
}

async function applySendRecord(
  db: DB,
  companyId: string,
  r: { ref: string; status: string; channel: string | null; to?: string; body?: string; subject: string | null; at?: string; detail?: string },
  report: ImportReport,
) {
  const at = r.at ? new Date(r.at) : new Date();
  const [c] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyId));
  const lang = c?.language ?? "es";
  let stage: Stage | null = null;
  const patch: Partial<typeof schema.companies.$inferInsert> = {};
  if (/^enviado$/i.test(r.status) && r.channel) {
    await logActivity(db, {
      companyId,
      type: r.channel === "whatsapp" ? "whatsapp_sent" : "email_sent",
      channel: r.channel,
      direction: "out",
      subject: r.subject,
      body: r.body,
      meta: { to: r.to, evidence: r.detail, legacyRef: r.ref },
      externalId: `legacy:send:${r.ref}`,
      occurredAt: at,
    });
    if (r.body) await draftMessage(db, companyId, { channel: r.channel, language: lang, body: r.body, subject: r.subject, toAddress: r.to, status: "sent", sentAt: at, sentVia: r.channel === "whatsapp" ? "whatsapp-desktop (manual)" : "gmail (manual)" });
    report.activities++;
    report.messages++;
    stage = "contacted";
    patch.lastContactAt = at;
    patch.nextAction = "Seguimiento si no hay respuesta";
    patch.nextActionAt = new Date(at.getTime() + 4 * 86400_000);
    await db.insert(schema.tasks).values({ companyId, title: "Primer seguimiento (sin respuesta)", kind: "follow_up", dueAt: patch.nextActionAt }).onConflictDoNothing();
  } else if (/rechazad|bounce/i.test(r.status)) {
    await logActivity(db, { companyId, type: "note", body: `Correo rechazado (${r.to}). ${r.detail ?? ""}`, externalId: `legacy:send:${r.ref}`, occurredAt: at });
    if (r.to) await db.update(schema.contacts).set({ emailStatus: "invalid" }).where(and(eq(schema.contacts.companyId, companyId), eq(schema.contacts.email, r.to.toLowerCase())));
    patch.nextAction = "Buscar otro canal: correo rechazado";
  } else if (/excluid/i.test(r.status)) {
    stage = "lost";
    patch.lostReason = r.detail;
    await logActivity(db, { companyId, type: "note", body: `Excluido: ${r.detail}`, externalId: `legacy:send:${r.ref}`, occurredAt: at });
  } else {
    await logActivity(db, { companyId, type: "note", body: `${r.status}: ${r.detail ?? ""}`, externalId: `legacy:send:${r.ref}`, occurredAt: at });
    patch.nextAction = r.detail?.slice(0, 200);
  }
  if (stage) patch.stage = stage;
  if (Object.keys(patch).length) await db.update(schema.companies).set(patch).where(eq(schema.companies.id, companyId));
}

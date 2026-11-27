import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { ExternalLink, MapPin, Phone, Mail, Globe, AtSign, Share2, Briefcase } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { ownedCompany } from "@/lib/companies";
import { Avatar, EmailChip, Panel, ScoreRing, StageChip, WebChip } from "@/components/ui";
import { ActionButton, InlineForm } from "@/components/action-button";
import { CompanyForm } from "@/components/company-form";
import { StageSelect } from "@/components/stage-select";
import { sector } from "@/lib/scoring/sectors";
import { findMarket } from "@/lib/scoring/markets";
import { money, relDate, shortDate } from "@/lib/ui";
import { aiConfigured } from "@/lib/ai/client";
import * as A from "@/app/actions";

const ACT_LABEL: Record<string, string> = { note: "Nota", stage_change: "Cambio de etapa", email_sent: "Correo enviado", email_received: "Respuesta recibida", whatsapp_sent: "WhatsApp enviado", linkedin_sent: "LinkedIn enviado", call: "Llamada", meeting: "Reunión", import: "Importación", sellbird: "Sellbird", demo: "Demo", proposal: "Propuesta", opt_out: "No contactar" };
const FACT_CLS: Record<string, string> = { confirmed: "bg-good-soft text-good", estimated: "bg-warn-soft text-warn", unavailable: "bg-sunken text-muted" };
const FACT_LABEL: Record<string, string> = { confirmed: "Confirmado", estimated: "Estimado", unavailable: "No disponible" };

export default async function CompanyPage({ params }: PageProps<"/companies/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const db = await getDb();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = await ownedCompany(db, user.uid, id);
  if (!c) notFound();
  const [contacts, signals, audits, facts, acts, tasks, proposals, demos, msgs] = await Promise.all([
    db.select().from(schema.contacts).where(eq(schema.contacts.companyId, id)),
    db.select().from(schema.signals).where(eq(schema.signals.companyId, id)),
    db.select().from(schema.siteAudits).where(eq(schema.siteAudits.companyId, id)).orderBy(desc(schema.siteAudits.fetchedAt)).limit(1),
    db.select().from(schema.facts).where(eq(schema.facts.companyId, id)).orderBy(desc(schema.facts.observedAt)),
    db.select().from(schema.activities).where(eq(schema.activities.companyId, id)).orderBy(desc(schema.activities.occurredAt)).limit(100),
    db.select().from(schema.tasks).where(eq(schema.tasks.companyId, id)).orderBy(schema.tasks.dueAt),
    db.select().from(schema.proposals).where(eq(schema.proposals.companyId, id)).orderBy(desc(schema.proposals.createdAt)).limit(1),
    db.select().from(schema.demos).where(eq(schema.demos.companyId, id)).orderBy(desc(schema.demos.createdAt)),
    db.select().from(schema.messages).where(eq(schema.messages.companyId, id)).orderBy(desc(schema.messages.createdAt)),
  ]);
  const audit = audits[0];
  const proposal = proposals[0];
  const sb = c.scoreBreakdown;
  const market = findMarket(c.country);
  const sec = sector(c.industryKey);
  const openTasks = tasks.filter((t) => t.status === "open");
  const drafts = msgs.filter((m) => m.status === "draft" || m.status === "approved");
  const search = `https://www.google.com/search?q=${encodeURIComponent(`${c.name} ${c.city ?? ""} ${c.country ?? ""}`)}`;

  return (
    <div className="fade-in">
      <div className="mb-3 flex items-center gap-1.5 text-xs text-muted"><Link href="/prospects" className="hover:text-fg">Prospectos</Link><span className="text-faint">/</span><span className="truncate">{c.name}</span></div>
      <section className="card relative mb-5 overflow-hidden">
        <div className="bg-grad-brand absolute inset-x-0 top-0 h-1 opacity-80" />
        <div className="dot-grid absolute inset-0 opacity-50 [mask-image:linear-gradient(to_left,black,transparent_60%)]" />
        <div className="relative flex flex-wrap items-center gap-5 p-5 md:p-6">
          <Avatar name={c.name} size={56} />
          <div className="min-w-0 flex-1">
            <h1 className="flex flex-wrap items-center gap-2 text-[24px] leading-tight font-semibold tracking-tight">{c.name}{c.doNotContact && <span className="chip bg-bad-soft text-bad">No contactar</span>}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-muted">
              <span>{sec.label}{c.sector && c.sector !== sec.label ? ` · ${c.sector}` : ""}</span><span className="text-faint">•</span><span className="inline-flex items-center gap-1"><MapPin size={12} />{[c.city, c.country].filter(Boolean).join(", ") || "Ubicación desconocida"}</span><WebChip status={c.websiteStatus} /><StageChip stage={c.stage} />
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right"><p className="text-[11px] text-faint">Score</p><p className="text-xs font-medium">{c.score >= 85 ? "Prioridad máxima" : c.score >= 70 ? "Muy interesante" : c.score >= 50 ? "Potencial" : "Baja prioridad"}</p></div>
            <ScoreRing score={c.score} size={60} stroke={5} />
          </div>
        </div>
        <div className="relative flex flex-wrap items-center gap-2 border-t border-line bg-panel-2 px-5 py-3">
          <StageSelect companyId={c.id} stage={c.stage} />
          <span className="mx-1 hidden h-5 w-px bg-line sm:block" />
          <ActionButton action={A.analyzeWebsite.bind(null, c.id)} label="Analizar sitio" pendingLabel="Analizando…" />
          {c.website && <ActionButton action={A.findContactsFor.bind(null, c.id)} label="Buscar contactos" pendingLabel="Buscando…" />}
          <ActionButton action={A.generateDemo.bind(null, c.id)} label="Generar demo" pendingLabel="Generando…" />
          <ActionButton action={A.generateProposal.bind(null, c.id, false)} label="Generar propuesta" pendingLabel="Generando…" variant="btn-primary" />
          {aiConfigured() && <ActionButton action={A.generateProposal.bind(null, c.id, true)} label="Propuesta con IA" pendingLabel="Escribiendo…" />}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Panel title="Scoring explicado" action={<span className="tabular text-xs text-muted">{c.score}/100</span>}>
            {sb ? (
              <>
                <div className="space-y-2">
                  {sb.reasons.map((r) => (
                    <div key={r.criterion} className="grid grid-cols-[150px_1fr_40px] items-center gap-3 text-[13px]">
                      <span className="text-muted">{r.criterion}</span>
                      <div><div className="h-1.5 rounded-full bg-sunken"><div className="h-1.5 rounded-full bg-[var(--chart-1)]" style={{ width: `${(r.points / r.max) * 100}%` }} /></div><div className="mt-0.5 text-xs text-faint">{r.why}</div></div>
                      <span className="tabular text-right font-medium">{r.points}/{r.max}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs text-faint">Confianza de datos: {Math.round(sb.confidence * 100)}% de los criterios tienen datos. Los criterios sin datos suman 0.</p>
              </>
            ) : <p className="text-[13px] text-muted">Sin calcular.</p>}
          </Panel>

          <Panel title="Recomendación comercial">
            <dl className="grid gap-3 text-[13px] sm:grid-cols-2">
              <div><dt className="text-xs text-muted">¿Por qué necesita una web?</dt><dd>{c.research?.whyNeedsWebsite ?? (c.websiteStatus === "none" ? "No tiene sitio web propio localizado." : audit?.issues.length ? `${audit.issues.length} problemas detectados en su sitio actual.` : "Pendiente de investigar.")}</dd></div>
              <div><dt className="text-xs text-muted">Servicio recomendado</dt><dd>{c.serviceOffered ?? c.research?.recommendedService ?? `Sitio para ${sec.label.toLowerCase()}: ${sec.mustHave.join(", ")}`}</dd></div>
              <div><dt className="text-xs text-muted">Problemas identificados</dt><dd>{[...(c.research?.problems ?? []), ...(audit?.issues.filter((i) => i.severity === "high").map((i) => i.message) ?? [])].slice(0, 4).join(" · ") || "—"}</dd></div>
              <div><dt className="text-xs text-muted">Oportunidades</dt><dd>{c.research?.opportunities?.join(" · ") || "—"}</dd></div>
              <div><dt className="text-xs text-muted">Argumento de venta</dt><dd>{c.research?.pitch ?? proposal?.valueProp ?? "—"}</dd></div>
              <div><dt className="text-xs text-muted">Probabilidad estimada</dt><dd>{c.score >= 85 ? "Alta (estimada)" : c.score >= 70 ? "Media-alta (estimada)" : c.score >= 50 ? "Media (estimada)" : "Baja (estimada)"} · basada en el score, no es un dato confirmado</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-muted">Siguiente acción</dt><dd className="font-medium">{c.doNotContact ? "No contactar." : c.nextAction ?? (c.websiteStatus === "unknown" ? "Analizar el sitio web" : contacts.length === 0 ? "Identificar al decisor y un canal de contacto" : !proposal ? "Generar propuesta y demo" : "Revisar y aprobar el mensaje en Outreach")}{c.nextActionAt ? ` · ${shortDate(c.nextActionAt)}` : ""}</dd></div>
            </dl>
          </Panel>

          <Panel title="Análisis del sitio web" action={audit ? <span className="text-xs text-faint">{relDate(audit.fetchedAt)}</span> : undefined}>
            {!c.website && c.websiteStatus !== "none" && (
              <div className="flex flex-wrap items-center gap-2 text-[13px]"><span className="text-muted">Sin URL registrada.</span><a className="btn" href={search} target="_blank" rel="noopener noreferrer">Buscar en Google</a><ActionButton action={A.verifyNoWebsite.bind(null, c.id) as (e?: string) => Promise<{ ok: boolean }>} promptText="¿Qué comprobaste? (p. ej. Maps sin web, búsqueda por nombre sin dominio)" label="Confirmar: no tiene web" /></div>
            )}
            {c.websiteStatus === "none" && <p className="text-[13px]">No tiene sitio web propio{signals.some((s) => s.code === "NO_WEBSITE_VERIFIED") ? " (verificado)" : " (sin verificar)"}. Oportunidad de sitio nuevo.</p>}
            {audit && (
              <div className="mt-2 space-y-3">
                {audit.error && <p className="rounded-md bg-warn-soft px-2.5 py-1.5 text-xs text-warn">{audit.error}</p>}
                <div className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
                  {[["HTTPS", audit.https], ["Responsive", audit.hasViewport], ["Formulario", audit.hasForm], ["Reservas online", audit.hasBooking], ["Analítica", audit.hasAnalytics], ["Píxel de anuncios", audit.hasAdsPixel]].map(([l, v]) => (
                    <div key={String(l)} className="rounded-md bg-sunken px-2.5 py-1.5"><div className="text-xs text-muted">{l}</div><div className={v === true ? "text-good" : v === false ? "text-bad" : "text-faint"}>{v === true ? "Sí" : v === false ? "No" : "—"}</div></div>
                  ))}
                  <div className="rounded-md bg-sunken px-2.5 py-1.5"><div className="text-xs text-muted">Respuesta</div><div className="tabular">{audit.responseMs ? `${audit.responseMs} ms` : "—"}</div></div>
                  <div className="rounded-md bg-sunken px-2.5 py-1.5"><div className="text-xs text-muted">Tecnología</div><div className="truncate">{audit.tech?.join(", ") || "—"}</div></div>
                </div>
                {audit.issues.length > 0 && (
                  <table className="w-full text-[13px]"><thead className="text-left text-xs text-muted"><tr><th className="py-1 font-medium">Problema</th><th className="font-medium">Evidencia</th></tr></thead>
                    <tbody className="divide-y divide-line">{audit.issues.map((i) => <tr key={i.code}><td className="py-1.5 pr-3"><span className={`chip mr-1.5 ${i.severity === "high" ? "bg-bad-soft text-bad" : i.severity === "medium" ? "bg-warn-soft text-warn" : "bg-sunken text-muted"}`}>{i.severity === "high" ? "Alta" : i.severity === "medium" ? "Media" : "Baja"}</span>{i.message}</td><td className="font-mono text-xs text-muted">{i.evidence}</td></tr>)}</tbody>
                  </table>
                )}
                {audit.screenshots.length > 0 && <div className="grid grid-cols-2 gap-2">{audit.screenshots.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md border border-line"><img src={s.url} alt={`Captura ${s.label} del sitio actual`} className="h-40 w-full object-cover object-top" /><div className="px-2 py-1 text-xs text-muted">Sitio actual · {s.label}</div></a>)}</div>}
              </div>
            )}
          </Panel>

          <Panel title={`Demos (${demos.length})`}>
            {demos.length === 0 ? <p className="text-[13px] text-muted">Aún no hay demo. Genera una para mostrarle cómo podría verse su sitio.</p> : (
              <div className="space-y-3">{demos.map((d) => (
                <div key={d.id} className="rounded-md border border-line p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
                    <span className="font-medium">{d.legacyPath ? "Demo original" : `Demo ${d.template}`}</span><span className="text-xs text-faint">{shortDate(d.createdAt)}</span>
                    <span className={`chip ${d.visibility === "link" ? "bg-accent-soft text-accent" : "bg-sunken text-muted"}`}>{d.visibility === "link" ? "Enlace compartible" : "Privada"}</span>
                    <a className="btn ml-auto" href={`/d/${d.shareToken}`} target="_blank" rel="noopener">Abrir <ExternalLink size={12} /></a>
                    <ActionButton action={A.setDemoVisibility.bind(null, d.id, d.visibility === "link" ? "private" : "link")} label={d.visibility === "link" ? "Hacer privada" : "Activar enlace"} />
                    <ActionButton action={A.captureDemo.bind(null, d.id)} label="Capturas" pendingLabel="Capturando…" />
                  </div>
                  {d.screenshots.length > 0 && <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{d.screenshots.slice(0, 8).map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded border border-line"><img src={s.url} alt={s.label} loading="lazy" className="h-24 w-full object-cover object-top" /></a>)}</div>}
                </div>
              ))}</div>
            )}
          </Panel>

          {proposal && (
            <Panel title="Propuesta de servicios" action={<Link href="/outreach" className="text-xs text-accent">Ir a Outreach</Link>}>
              <dl className="grid gap-3 text-[13px] sm:grid-cols-2">
                <div className="sm:col-span-2"><dt className="text-xs text-muted">Resumen</dt><dd>{proposal.summary}</dd></div>
                <div><dt className="text-xs text-muted">Problema</dt><dd>{proposal.problem}</dd></div>
                <div><dt className="text-xs text-muted">Oportunidad</dt><dd>{proposal.opportunity}</dd></div>
                <div><dt className="text-xs text-muted">Servicio</dt><dd>{proposal.service}</dd></div>
                <div><dt className="text-xs text-muted">Precio estimado · tiempo</dt><dd className="tabular">{money(proposal.priceMin ?? 0, proposal.currency)} – {money(proposal.priceMax ?? 0, proposal.currency)} · {proposal.timelineWeeks}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-muted">Alcance</dt><dd><ul className="mt-1 grid gap-1 sm:grid-cols-2">{proposal.scope.map((s) => <li key={s.item}>· {s.item} <span className="text-faint">— {s.detail}</span></li>)}</ul></dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-muted">Propuesta de valor</dt><dd>{proposal.valueProp}</dd></div>
              </dl>
              {market && <p className="mt-3 text-xs text-faint">Precio orientativo para {market.name}: agencias locales cobran aprox. {money(market.localPriceUsd[0])}–{money(market.localPriceUsd[1])} (estimación). {drafts.length} mensajes pendientes de aprobar.</p>}
            </Panel>
          )}

          <Panel title="Historial de comunicaciones">
            <InlineForm action={A.addNote.bind(null, c.id)} submit="Registrar">
              <div className="flex flex-col gap-2 sm:flex-row">
                <select name="type" className="input sm:w-48"><option value="note">Nota</option><option value="call">Llamada</option><option value="meeting">Reunión</option><option value="email_received">Respuesta por correo</option><option value="whatsapp_received">Respuesta por WhatsApp</option></select>
                <textarea name="body" required rows={2} className="input" placeholder="Qué pasó, qué dijo, qué sigue…" />
              </div>
            </InlineForm>
            <ol className="mt-4 space-y-3 border-l border-line pl-4">
              {acts.map((a) => (
                <li key={a.id} className="relative text-[13px]">
                  <span className={`absolute -left-[21px] top-1.5 size-2 rounded-full ${a.direction === "in" ? "bg-good" : a.type.endsWith("_sent") ? "bg-accent" : "bg-line-strong"}`} />
                  <div className="flex items-center gap-2 text-xs text-muted"><span className="font-medium text-fg">{ACT_LABEL[a.type] ?? a.type}</span><span>{relDate(a.occurredAt)}</span>{(a.meta as { via?: string } | null)?.via && <span className="text-faint">vía {(a.meta as { via?: string }).via}</span>}</div>
                  {a.subject && <div className="font-medium">{a.subject}</div>}
                  {a.body && <p className="whitespace-pre-line text-muted line-clamp-6">{a.body}</p>}
                </li>
              ))}
              {acts.length === 0 && <li className="text-[13px] text-muted">Sin actividad todavía.</li>}
            </ol>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title="Información general">
            <ul className="space-y-2 text-[13px]">
              {c.website && <li className="flex gap-2"><Globe size={14} className="mt-0.5 shrink-0 text-faint" /><a className="truncate text-accent hover:underline" href={c.website} target="_blank" rel="noopener noreferrer nofollow">{c.website}</a></li>}
              {c.address && <li className="flex gap-2"><MapPin size={14} className="mt-0.5 shrink-0 text-faint" />{c.mapsUrl ? <a className="hover:underline" href={c.mapsUrl} target="_blank" rel="noopener noreferrer">{c.address}</a> : c.address}</li>}
              {!c.address && c.mapsUrl && <li className="flex gap-2"><MapPin size={14} className="mt-0.5 shrink-0 text-faint" /><a className="text-accent hover:underline" href={c.mapsUrl} target="_blank" rel="noopener noreferrer">Ver en mapa</a></li>}
              {c.phone && <li className="flex gap-2"><Phone size={14} className="mt-0.5 shrink-0 text-faint" /><a href={`tel:${c.phone}`}>{c.phone}</a></li>}
              {c.email && <li className="flex gap-2"><Mail size={14} className="mt-0.5 shrink-0 text-faint" />{c.email}</li>}
              {c.instagram && <li className="flex gap-2"><AtSign size={14} className="mt-0.5 shrink-0 text-faint" /><a className="truncate hover:underline" href={c.instagram} target="_blank" rel="noopener noreferrer">{c.instagram.replace(/^https?:\/\/(www\.)?/, "")}</a></li>}
              {c.facebook && <li className="flex gap-2"><Share2 size={14} className="mt-0.5 shrink-0 text-faint" /><a className="truncate hover:underline" href={c.facebook} target="_blank" rel="noopener noreferrer">{c.facebook.replace(/^https?:\/\/(www\.)?/, "")}</a></li>}
              {c.linkedin && <li className="flex gap-2"><Briefcase size={14} className="mt-0.5 shrink-0 text-faint" /><a className="truncate hover:underline" href={c.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a></li>}
              <li className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-muted">
                <span>Reseñas: {c.reviewsCount != null ? `${c.reviewsCount}${c.rating ? ` · ${c.rating}★` : ""}` : "N/D"}</span>
                <span>Tamaño: {c.employees ? `${c.employees} empleados` : c.sizeEstimate ?? "N/D"}</span>
                <span>Idioma: {c.language}</span>
                {market && <span>Mercado nivel {market.tier}</span>}
              </li>
              {c.description && <li className="text-muted">{c.description}</li>}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
              <a className="btn" href={search} target="_blank" rel="noopener noreferrer">Google</a>
              <a className="btn" href={`https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(c.name)}`} target="_blank" rel="noopener noreferrer">Buscar en LinkedIn</a>
              {!c.doNotContact && <ActionButton action={A.markDoNotContact.bind(null, c.id) as (r?: string) => Promise<{ ok: boolean }>} promptText="Motivo (p. ej. pidió no ser contactado)" label="No contactar" variant="btn-danger" />}
            </div>
          </Panel>

          <Panel title={`Decisores y contactos (${contacts.length})`}>
            <ul className="space-y-3 text-[13px]">
              {contacts.map((p) => (
                <li key={p.id} className="rounded-md bg-sunken px-3 py-2">
                  <div className="font-medium">{p.name ?? "Sin nombre"}{p.title && <span className="font-normal text-muted"> · {p.title}</span>}</div>
                  {p.email && <div className="flex items-center gap-2"><span className="truncate">{p.email}</span><EmailChip status={p.emailStatus} /></div>}
                  {p.phone && <div className="text-muted">{p.phone}</div>}
                  {p.linkedin && <a className="text-xs text-accent hover:underline" href={p.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a>}
                  <div className="text-xs text-faint">Fuente: {p.sourceUrl ? <a className="hover:underline" href={p.sourceUrl} target="_blank" rel="noopener noreferrer">{p.sourceLabel ?? p.sourceUrl}</a> : p.sourceLabel ?? "—"} · {shortDate(p.createdAt)}</div>
                </li>
              ))}
            </ul>
            <details className="mt-3"><summary className="cursor-pointer text-xs text-accent">Añadir contacto</summary>
              <div className="mt-2"><InlineForm action={A.addContact.bind(null, c.id)} submit="Añadir">
                <input name="name" placeholder="Nombre" className="input" /><input name="title" placeholder="Cargo" className="input" /><input name="email" type="email" placeholder="Correo (solo si es público)" className="input" /><input name="phone" placeholder="Teléfono" className="input" /><input name="linkedin" placeholder="URL LinkedIn" className="input" /><input name="sourceUrl" placeholder="URL de la fuente (obligatorio citarla)" className="input" />
              </InlineForm></div>
            </details>
          </Panel>

          <Panel title={`Próximas tareas (${openTasks.length})`}>
            <ul className="mb-3 space-y-2 text-[13px]">
              {openTasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2"><div><div>{t.title}</div><div className={`text-xs ${t.dueAt && new Date(t.dueAt) < new Date() ? "text-bad" : "text-muted"}`}>{t.dueAt ? relDate(t.dueAt) : "Sin fecha"}</div></div><ActionButton action={A.completeTask.bind(null, t.id)} label="Hecha" /></li>
              ))}
              {openTasks.length === 0 && <li className="text-muted">Sin tareas abiertas.</li>}
            </ul>
            <InlineForm action={A.addTask.bind(null, c.id)} submit="Añadir tarea">
              <input name="title" required placeholder="Tarea" className="input" />
              <div className="flex gap-2"><select name="kind" className="input"><option value="follow_up">Seguimiento</option><option value="call">Llamada</option><option value="meeting">Reunión</option><option value="proposal">Propuesta</option><option value="research">Investigación</option></select><input type="datetime-local" name="dueAt" className="input" /></div>
            </InlineForm>
          </Panel>

          <Panel title={`Señales (${signals.length})`}>
            {signals.length === 0 ? <p className="text-[13px] text-muted">Sin señales detectadas.</p> : <ul className="space-y-1.5 text-[13px]">{signals.map((s) => <li key={s.id}><span className={`chip mr-1.5 ${s.kind === "growth" ? "bg-accent-soft text-accent" : "bg-warn-soft text-warn"}`}>{s.kind === "growth" ? "Crecimiento" : "Necesidad"}</span>{s.label}<span className="text-xs text-faint"> · {s.source}{s.evidenceUrl && <> · <a className="hover:underline" href={s.evidenceUrl} target="_blank" rel="noopener noreferrer">evidencia</a></>}</span></li>)}</ul>}
          </Panel>

          <Panel title="Oportunidad">
            <CompanyForm action={A.updateCompany.bind(null, c.id)} values={{ name: c.name, country: c.country, city: c.city, address: c.address, sector: c.sector, industryKey: c.industryKey, website: c.website, websiteStatus: c.websiteStatus, phone: c.phone, email: c.email, language: c.language, currency: c.currency, serviceOffered: c.serviceOffered, assignee: c.assignee, nextAction: c.nextAction, description: c.description, nextActionAt: c.nextActionAt?.toISOString().slice(0, 10) ?? "", estimatedValue: c.estimatedValue ?? "", employees: c.employees ?? "" }} />
            {c.stage === "lost" && <p className="mt-3 text-[13px]"><span className="text-muted">Motivo de pérdida:</span> {c.lostReason ?? "—"}</p>}
          </Panel>

          <Panel title={`Fuentes y confiabilidad (${facts.length})`}>
            <ul className="space-y-2 text-[13px]">
              {facts.map((f) => (
                <li key={f.id}><span className={`chip mr-1.5 ${FACT_CLS[f.status]}`}>{FACT_LABEL[f.status]}</span><span className="text-muted">{f.field}:</span> {f.value ?? "—"}<div className="text-xs text-faint">{f.sourceUrl ? <a className="hover:underline" href={f.sourceUrl} target="_blank" rel="noopener noreferrer">{f.sourceLabel ?? f.sourceUrl}</a> : f.sourceLabel ?? "Sin fuente"} · {shortDate(f.observedAt)}</div></li>
              ))}
              {facts.length === 0 && <li className="text-muted">Sin datos de procedencia.</li>}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}

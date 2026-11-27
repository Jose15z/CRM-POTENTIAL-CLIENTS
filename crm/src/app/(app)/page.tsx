import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { dashboardData, topActions } from "@/lib/queries";
import { PageHeader, Panel, Stat, ScoreBadge, WebChip } from "@/components/ui";
import { HBar, TrendLines, VBar } from "@/components/charts";
import { STAGE_LABEL, money, relDate } from "@/lib/ui";
import type { Stage } from "@/lib/db/schema";

export default async function Dashboard() {
  const user = await requireUser();
  const db = await getDb();
  const [d, a] = await Promise.all([dashboardData(db, user.uid), topActions(db, user.uid)]);
  const m = d.metrics;
  const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
  return (
    <div className="fade-in">
      <PageHeader title="Dashboard" sub={`${m.priority} prospectos prioritarios · ${m.followUpsDue} seguimientos para hoy · ${money(m.pipelineUsd)} en pipeline`} actions={<><Link href="/discover" className="btn">Descubrir empresas</Link><Link href="/outreach" className="btn-primary">Revisar outreach</Link></>} />

      <div className="card mb-4 grid grid-cols-2 divide-line sm:grid-cols-3 lg:grid-cols-6 [&>*]:border-line [&>*]:border-b [&>*]:border-r">
        <Stat label="Empresas" value={m.companies} hint={`${m.newProspects} nuevas esta semana`} href="/prospects" />
        <Stat label="Prioritarias (70+)" value={m.priority} tone="accent" href="/prospects?min=70" />
        <Stat label="Sin página web" value={m.noWebsite} href="/prospects?web=none" />
        <Stat label="Web desactualizada" value={m.outdated} href="/prospects?web=poor" />
        <Stat label="Contactos" value={m.contacts} hint={`${m.contactsNamed} con nombre`} />
        <Stat label="Verificados" value={m.verified} tone={m.verified ? "good" : undefined} />
        <Stat label="Propuestas" value={m.proposals} href="/outreach" />
        <Stat label="Mensajes enviados" value={m.sent} />
        <Stat label="Respuestas" value={m.replies} hint={`tasa ${pct(m.replyRate)}`} />
        <Stat label="Seguimientos hoy" value={m.followUpsDue} tone={m.followUpsDue ? "warn" : undefined} href="/follow-ups" />
        <Stat label="Reuniones" value={m.meetings} href="/pipeline" />
        <Stat label="Ganados / perdidos" value={`${m.won} / ${m.lost}`} hint={`conversión ${pct(m.conversion)}`} />
      </div>
      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <div className="card"><Stat label="Valor potencial del pipeline (USD, estimado)" value={money(m.pipelineUsd)} hint="Suma del valor estimado en etapas abiertas, convertido a USD con tipos de cambio aproximados" /></div>
        <div className="card"><Stat label="Ingresos cerrados (USD)" value={money(m.closedUsd)} tone={m.closedUsd ? "good" : undefined} hint="Valor de oportunidades ganadas" /></div>
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Seguimientos de hoy" action={<Link href="/follow-ups" className="text-xs text-accent">Ver todos</Link>}>
          {a.dueTasks.length === 0 ? <p className="text-[13px] text-muted">Nada vencido. Buen momento para calificar nuevos prospectos.</p> : (
            <ul className="-my-1 divide-y divide-line">
              {a.dueTasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0"><Link href={`/companies/${t.companyId}`} className="font-medium hover:underline">{t.company}</Link><div className="truncate text-xs text-muted">{t.title}</div></div>
                  <span className={`shrink-0 text-xs ${t.dueAt && new Date(t.dueAt) < new Date(new Date().setHours(0, 0, 0, 0)) ? "text-bad" : "text-muted"}`}>{relDate(t.dueAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Mejores oportunidades sin contactar" action={<Link href="/prospects?sort=score" className="text-xs text-accent">Prospectos</Link>}>
          {a.best.length === 0 ? <p className="text-[13px] text-muted">Aún no hay prospectos calificados.</p> : (
            <ul className="-my-1 divide-y divide-line">
              {a.best.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0"><Link href={`/companies/${c.id}`} className="font-medium hover:underline">{c.name}</Link><div className="truncate text-xs text-muted">{c.country ?? "—"} · {STAGE_LABEL[c.stage as Stage]}{c.nextAction ? ` · ${c.nextAction}` : ""}</div></div>
                  <div className="flex shrink-0 items-center gap-2"><WebChip status={c.websiteStatus} /><ScoreBadge score={c.score} /></div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Evolución semanal"><TrendLines data={d.evolution} series={[{ key: "prospectos", label: "Prospectos nuevos", color: "var(--chart-1)" }, { key: "enviados", label: "Mensajes enviados", color: "var(--chart-2)" }, { key: "respuestas", label: "Respuestas", color: "var(--chart-3)" }]} /></Panel>
        <Panel title="Conversión por etapa"><VBar data={d.funnel.map((f) => ({ name: STAGE_LABEL[f.name as Stage], value: f.value }))} /></Panel>
        <Panel title="Prospectos por país"><HBar data={d.byCountry} /></Panel>
        <Panel title="Prospectos por industria"><HBar data={d.byIndustry} /></Panel>
        <Panel title="Empresas por prioridad"><HBar data={d.byTier} height={160} /></Panel>
        <Panel title="Ingresos potenciales y cerrados (USD)"><HBar data={d.revenue} height={120} format="usd" /></Panel>
        <Panel title="Oportunidades por mercado" className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="text-left text-xs text-muted"><tr><th className="py-1.5 font-medium">Mercado</th><th className="font-medium text-right">Prospectos</th><th className="font-medium text-right">Prioritarios</th><th className="font-medium text-right">Valor estimado (USD)</th></tr></thead>
              <tbody className="divide-y divide-line">{d.markets.map((mk) => (<tr key={mk.name}><td className="py-1.5"><Link className="hover:underline" href={`/prospects?country=${encodeURIComponent(mk.name)}`}>{mk.name}</Link></td><td className="tabular text-right">{mk.prospects}</td><td className="tabular text-right">{mk.priority}</td><td className="tabular text-right">{money(mk.valueUsd)}</td></tr>))}</tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}

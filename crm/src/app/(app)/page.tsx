import Link from "next/link";
import { Building2, Star, Globe, Wrench, Users, BadgeCheck, FileText, Send, MessageSquareReply, CalendarClock, CalendarCheck, Trophy, ArrowRight, TrendingUp, Wallet, Flame, CircleCheckBig } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { dashboardData, topActions } from "@/lib/queries";
import { Panel, Stat, ScoreRing, WebChip, Avatar, EmptyState } from "@/components/ui";
import { HBar, TrendLines } from "@/components/charts";
import { STAGE_LABEL, STAGE_COLOR, money, relDate } from "@/lib/ui";
import type { Stage } from "@/lib/stages";

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "America/Bogota" }).format(new Date()));
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

export default async function Dashboard() {
  const user = await requireUser();
  const db = await getDb();
  const [d, a] = await Promise.all([dashboardData(db, user.uid), topActions(db, user.uid)]);
  const m = d.metrics;
  const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
  const spark = (k: "prospectos" | "enviados" | "respuestas") => d.evolution.map((e) => Number(e[k]));
  const name = user.name.split(" ")[0];
  const today = new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Bogota" });
  const funnelMax = Math.max(...d.funnel.map((f) => f.value), 1);

  return (
    <div className="stagger space-y-6">
      {/* Hero */}
      <section className="card relative overflow-hidden">
        <div className="dot-grid absolute inset-0 opacity-60 [mask-image:linear-gradient(to_left,black,transparent_70%)]" />
        <div className="bg-grad-brand absolute -top-24 -right-16 size-72 rounded-full opacity-[0.13] blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-6 p-6 md:p-7">
          <div>
            <p className="text-xs font-medium text-faint first-letter:uppercase">{today}</p>
            <h1 className="mt-1 text-[28px] leading-tight font-semibold tracking-tight">
              {greeting()}, <span className="text-gradient capitalize">{name}</span>
            </h1>
            <p className="mt-2 max-w-xl text-[13.5px] text-muted">
              Tienes <b className="text-fg">{m.followUpsDue} seguimientos</b> para hoy, <b className="text-fg">{m.priority} prospectos prioritarios</b> y{" "}
              <b className="text-fg">{money(m.pipelineUsd)}</b> en pipeline abierto.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/discover" className="btn"><Globe size={14} />Descubrir empresas</Link>
            <Link href="/outreach" className="btn-primary">Revisar outreach<ArrowRight size={14} /></Link>
          </div>
        </div>
      </section>

      {/* Revenue strip */}
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="card relative overflow-hidden p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted"><Wallet size={13} />Pipeline abierto (USD, estimado)</p>
              <p className="tabular mt-1 text-[34px] leading-none font-semibold tracking-tight">{money(m.pipelineUsd)}</p>
              <p className="mt-2 text-[11px] text-faint">Valor estimado en etapas abiertas, convertido con tipos de cambio aproximados.</p>
            </div>
            <div className="grid grid-cols-3 gap-6 text-right">
              <div><p className="text-[11px] text-faint">Cerrado</p><p className="tabular text-lg font-semibold text-good">{money(m.closedUsd)}</p></div>
              <div><p className="text-[11px] text-faint">Conversión</p><p className="tabular text-lg font-semibold">{pct(m.conversion)}</p></div>
              <div><p className="text-[11px] text-faint">Ganados / perdidos</p><p className="tabular text-lg font-semibold">{m.won}<span className="text-faint"> / {m.lost}</span></p></div>
            </div>
          </div>
          <div className="mt-5 space-y-1.5">
            {d.funnel.map((f) => (
              <div key={f.name} className="grid grid-cols-[130px_1fr_36px] items-center gap-3 text-xs">
                <span className="flex items-center gap-1.5 truncate text-muted"><span className="size-1.5 rounded-full" style={{ background: STAGE_COLOR[f.name as Stage] }} />{STAGE_LABEL[f.name as Stage]}</span>
                <div className="h-2 overflow-hidden rounded-full bg-sunken">
                  <div className="grow-x h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${(f.value / funnelMax) * 100}%`, opacity: 0.45 + (f.value / funnelMax) * 0.55 }} />
                </div>
                <span className="tabular text-right font-medium">{f.value}</span>
              </div>
            ))}
          </div>
        </div>
        <Panel title="Foco de hoy" icon={Flame} flush>
          {a.dueTasks.length === 0 ? (
            <EmptyState icon={CircleCheckBig} title="Nada vencido">Buen momento para calificar nuevos prospectos.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {a.dueTasks.slice(0, 6).map((t) => {
                const late = t.dueAt && new Date(t.dueAt) < new Date(new Date().setHours(0, 0, 0, 0));
                return (
                  <li key={t.id}>
                    <Link href={`/companies/${t.companyId}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-sunken">
                      <Avatar name={t.company} size={28} />
                      <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-medium">{t.company}</p><p className="truncate text-[11.5px] text-muted">{t.title}</p></div>
                      <span className={`chip ${late ? "bg-bad-soft text-bad" : "bg-sunken text-muted"}`}>{relDate(t.dueAt)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Link href="/follow-ups" className="flex items-center justify-center gap-1 border-t border-line px-4 py-2.5 text-xs font-medium text-accent hover:bg-sunken">Ver todos los seguimientos<ArrowRight size={12} /></Link>
        </Panel>
      </section>

      {/* KPI grid */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Empresas" value={m.companies} hint={`${m.newProspects} nuevas esta semana`} href="/prospects" icon={Building2} tone="accent" spark={spark("prospectos")} />
        <Stat label="Prioritarias (70+)" value={m.priority} href="/prospects?min=70" icon={Star} tone="accent" />
        <Stat label="Sin página web" value={m.noWebsite} href="/prospects?web=none" icon={Globe} tone="bad" />
        <Stat label="Web desactualizada" value={m.outdated} href="/prospects?web=poor" icon={Wrench} tone="warn" />
        <Stat label="Contactos" value={m.contacts} hint={`${m.contactsNamed} con nombre`} icon={Users} />
        <Stat label="Verificados" value={m.verified} icon={BadgeCheck} tone={m.verified ? "good" : "neutral"} />
        <Stat label="Propuestas" value={m.proposals} href="/outreach" icon={FileText} />
        <Stat label="Mensajes enviados" value={m.sent} icon={Send} tone="accent" spark={spark("enviados")} />
        <Stat label="Respuestas" value={m.replies} hint={`tasa ${pct(m.replyRate)}`} icon={MessageSquareReply} tone="good" spark={spark("respuestas")} />
        <Stat label="Seguimientos hoy" value={m.followUpsDue} href="/follow-ups" icon={CalendarClock} tone={m.followUpsDue ? "warn" : "neutral"} />
        <Stat label="Reuniones" value={m.meetings} href="/pipeline" icon={CalendarCheck} tone="accent" />
        <Stat label="Ganados" value={m.won} hint={`${m.lost} perdidos`} icon={Trophy} tone="good" />
      </section>

      {/* Best opportunities + trend */}
      <section className="grid gap-4 lg:grid-cols-5">
        <Panel title="Mejores oportunidades sin contactar" icon={TrendingUp} className="lg:col-span-2" flush action={<Link href="/prospects?sort=score" className="text-xs font-medium text-accent">Ver todas</Link>}>
          {a.best.length === 0 ? <EmptyState icon={Star} title="Aún no hay prospectos calificados" /> : (
            <ul className="divide-y divide-line">
              {a.best.map((c) => (
                <li key={c.id}>
                  <Link href={`/companies/${c.id}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-sunken">
                    <Avatar name={c.name} size={30} />
                    <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-medium">{c.name}</p><p className="truncate text-[11.5px] text-muted">{c.country ?? "—"} · {STAGE_LABEL[c.stage as Stage]}</p></div>
                    <WebChip status={c.websiteStatus} />
                    <ScoreRing score={c.score} size={34} stroke={3} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Evolución semanal" className="lg:col-span-3">
          <TrendLines data={d.evolution} series={[{ key: "prospectos", label: "Prospectos nuevos", color: "var(--chart-1)" }, { key: "enviados", label: "Mensajes enviados", color: "var(--chart-2)" }, { key: "respuestas", label: "Respuestas", color: "var(--chart-3)" }]} />
        </Panel>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Panel title="Prospectos por país"><HBar data={d.byCountry} /></Panel>
        <Panel title="Prospectos por industria"><HBar data={d.byIndustry} /></Panel>
        <Panel title="Empresas por prioridad"><HBar data={d.byTier} height={160} /></Panel>
        <Panel title="Ingresos potenciales y cerrados (USD)"><HBar data={d.revenue} height={120} format="usd" /></Panel>
      </section>

      <Panel title="Oportunidades por mercado" flush>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-panel-2 text-left text-xs text-muted"><tr><th className="px-4 py-2 font-medium">Mercado</th><th className="px-4 text-right font-medium">Prospectos</th><th className="px-4 text-right font-medium">Prioritarios</th><th className="px-4 font-medium">Peso</th><th className="px-4 text-right font-medium">Valor estimado (USD)</th></tr></thead>
            <tbody className="divide-y divide-line">
              {d.markets.map((mk) => {
                const max = Math.max(...d.markets.map((x) => x.prospects), 1);
                return (
                  <tr key={mk.name} className="hover:bg-sunken/60">
                    <td className="px-4 py-2"><Link className="font-medium hover:underline" href={`/prospects?country=${encodeURIComponent(mk.name)}`}>{mk.name}</Link></td>
                    <td className="tabular px-4 text-right">{mk.prospects}</td>
                    <td className="tabular px-4 text-right">{mk.priority}</td>
                    <td className="w-40 px-4"><div className="h-1.5 rounded-full bg-sunken"><div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${(mk.prospects / max) * 100}%` }} /></div></td>
                    <td className="tabular px-4 text-right">{money(mk.valueUsd)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

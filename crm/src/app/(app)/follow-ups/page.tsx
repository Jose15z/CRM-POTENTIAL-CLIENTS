/* eslint-disable react-hooks/purity -- server component: renders once per request, time-based queries are intended */
import Link from "next/link";
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { CalendarClock } from "lucide-react";
import { PageHeader, Panel } from "@/components/ui";
import { ActionButton } from "@/components/action-button";
import { completeTask } from "@/app/actions";
import { relDate } from "@/lib/ui";

type TaskRow = { id: string; title: string; kind: string; dueAt: Date | null; companyId: string; company: string; stage: string; dnc: boolean };

function TaskList({ list, empty }: { list: TaskRow[]; empty: string }) {
  if (list.length === 0) return <p className="text-[13px] text-muted">{empty}</p>;
  return (
    <ul className="-my-1 divide-y divide-line">{list.map((t) => (
      <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-[13px]">
        <div className="min-w-0"><Link href={`/companies/${t.companyId}`} className="font-medium hover:underline">{t.company}</Link>{t.dnc && <span className="chip ml-1 bg-bad-soft text-bad">No contactar</span>}<div className="truncate text-xs text-muted">{t.title} · {relDate(t.dueAt)}</div></div>
        <ActionButton action={completeTask.bind(null, t.id)} label="Hecha" />
      </li>))}</ul>
  );
}

export default async function FollowUps({ searchParams }: PageProps<"/follow-ups">) {
  const user = await requireUser();
  const sp = await searchParams;
  const db = await getDb();
  const C = schema.companies;
  const T = schema.tasks;
  const owned = db.select({ id: C.id }).from(C).where(eq(C.ownerId, user.uid));
  const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
  const endToday = new Date(startToday.getTime() + 86400_000);

  const tasks = await db
    .select({ id: T.id, title: T.title, kind: T.kind, dueAt: T.dueAt, companyId: C.id, company: C.name, stage: C.stage, dnc: C.doNotContact })
    .from(T).innerJoin(C, eq(C.id, T.companyId))
    .where(and(eq(C.ownerId, user.uid), eq(T.status, "open")))
    .orderBy(sql`${T.dueAt} asc nulls last`);
  const overdue = tasks.filter((t) => t.dueAt && t.dueAt < startToday);
  const today = tasks.filter((t) => t.dueAt && t.dueAt >= startToday && t.dueAt < endToday);
  const upcoming = tasks.filter((t) => t.dueAt && t.dueAt >= endToday);
  const meetings = tasks.filter((t) => t.kind === "meeting");

  const replies = await db
    .select({ id: schema.activities.id, body: schema.activities.body, at: schema.activities.occurredAt, companyId: C.id, company: C.name, meta: schema.activities.meta })
    .from(schema.activities).innerJoin(C, eq(C.id, schema.activities.companyId))
    .where(and(eq(C.ownerId, user.uid), eq(schema.activities.type, "email_received"), gte(schema.activities.occurredAt, new Date(Date.now() - 30 * 86400_000))))
    .orderBy(desc(schema.activities.occurredAt)).limit(20);
  const pendingContact = await db
    .select({ id: C.id, name: C.name, country: C.country, score: C.score, stage: C.stage })
    .from(C)
    .where(and(eq(C.ownerId, user.uid), inArray(C.stage, ["contact_identified", "proposal_ready"]), eq(C.doNotContact, false)))
    .orderBy(desc(C.score)).limit(15);
  const stale = await db
    .select({ id: C.id, name: C.name, lastContactAt: C.lastContactAt })
    .from(C)
    .where(and(eq(C.ownerId, user.uid), inArray(C.stage, ["contacted", "follow_up"]), eq(C.doNotContact, false), lt(C.lastContactAt, new Date(Date.now() - 7 * 86400_000)), sql`not exists (select 1 from tasks t where t.company_id = ${C.id} and t.status = 'open')`))
    .limit(15);
  const [proposals] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.messages).where(and(inArray(schema.messages.companyId, owned), inArray(schema.messages.status, ["draft", "approved"]), eq(schema.messages.channel, "email")));

  // Month calendar
  const monthParam = typeof sp.m === "string" && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : null;
  const base = monthParam ? new Date(`${monthParam}-01T00:00:00`) : new Date(startToday.getFullYear(), startToday.getMonth(), 1);
  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const gridStart = new Date(first); gridStart.setDate(1 - ((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => new Date(gridStart.getTime() + i * 86400_000));
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const byDay = new Map<string, typeof tasks>();
  for (const t of tasks) if (t.dueAt) byDay.set(key(t.dueAt), [...(byDay.get(key(t.dueAt)) ?? []), t]);
  const mStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const prev = new Date(first.getFullYear(), first.getMonth() - 1, 1);
  const next = new Date(first.getFullYear(), first.getMonth() + 1, 1);


  return (
    <div className="fade-in">
      <PageHeader icon={CalendarClock} eyebrow="Ventas" title="Seguimientos" sub={`${overdue.length} vencidos · ${today.length} para hoy · ${upcoming.length} próximos · ${proposals?.n ?? 0} propuestas por enviar`} actions={<Link href="/outreach" className="btn-primary">Ir a Outreach</Link>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={`Vencidos (${overdue.length})`}><TaskList list={overdue} empty="Nada vencido." /></Panel>
        <Panel title={`Hoy (${today.length})`}><TaskList list={today} empty="Nada para hoy." /></Panel>
        <Panel title={`Próximos (${upcoming.length})`}><TaskList list={upcoming.slice(0, 15)} empty="Sin tareas próximas." /></Panel>
        <Panel title={`Respuestas recibidas (30 días)`} className="lg:col-span-2">
          {replies.length === 0 ? <p className="text-[13px] text-muted">Sin respuestas registradas. Regístralas en la ficha o llegarán desde Sellbird.</p> : <ul className="-my-1 divide-y divide-line">{replies.map((r) => <li key={r.id} className="py-2 text-[13px]"><Link href={`/companies/${r.companyId}`} className="font-medium hover:underline">{r.company}</Link> <span className="text-xs text-muted">{relDate(r.at)}{(r.meta as { intent?: string } | null)?.intent ? ` · ${(r.meta as { intent?: string }).intent}` : ""}</span><p className="line-clamp-2 text-muted">{r.body}</p></li>)}</ul>}
        </Panel>
        <Panel title={`Reuniones (${meetings.length})`}><TaskList list={meetings} empty="Sin reuniones agendadas." /></Panel>
        <Panel title="Contactos pendientes"><ul className="-my-1 divide-y divide-line text-[13px]">{pendingContact.map((c) => <li key={c.id} className="flex justify-between py-2"><Link className="hover:underline" href={`/companies/${c.id}`}>{c.name}</Link><span className="tabular text-xs text-muted">{c.score}</span></li>)}{pendingContact.length === 0 && <li className="py-2 text-muted">Ninguno.</li>}</ul></Panel>
        <Panel title="Sin seguimiento programado (+7 días)" className="lg:col-span-2"><ul className="-my-1 divide-y divide-line text-[13px]">{stale.map((c) => <li key={c.id} className="flex justify-between py-2"><Link className="hover:underline" href={`/companies/${c.id}`}>{c.name}</Link><span className="text-xs text-muted">último contacto {relDate(c.lastContactAt)}</span></li>)}{stale.length === 0 && <li className="py-2 text-muted">Todo contacto activo tiene un siguiente paso.</li>}</ul></Panel>
      </div>

      <Panel title="Calendario" className="mt-4" action={<div className="flex items-center gap-2 text-xs"><Link className="btn" href={`?m=${mStr(prev)}`}>←</Link><span className="font-medium capitalize">{first.toLocaleDateString("es-CO", { month: "long", year: "numeric" })}</span><Link className="btn" href={`?m=${mStr(next)}`}>→</Link></div>}>
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border border-line bg-line text-xs">
          {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => <div key={d} className="bg-sunken px-2 py-1 font-medium text-muted">{d}</div>)}
          {days.map((d) => {
            const items = byDay.get(key(d)) ?? [];
            const isToday = key(d) === key(startToday);
            return (
              <div key={d.toISOString()} className={`min-h-20 bg-panel p-1.5 ${d.getMonth() !== first.getMonth() ? "opacity-40" : ""}`}>
                <div className={`mb-1 tabular ${isToday ? "inline-grid size-5 place-items-center rounded-full bg-accent text-white" : "text-muted"}`}>{d.getDate()}</div>
                {items.slice(0, 3).map((t) => <Link key={t.id} href={`/companies/${t.companyId}`} className={`mb-0.5 block truncate rounded px-1 py-0.5 ${t.kind === "meeting" ? "bg-accent-soft text-accent" : "bg-sunken"}`} title={`${t.company}: ${t.title}`}>{t.company}</Link>)}
                {items.length > 3 && <div className="text-faint">+{items.length - 3}</div>}
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-faint">Las reuniones aparecen resaltadas. Crea tareas desde la ficha de cada empresa.</p>
      </Panel>
    </div>
  );
}

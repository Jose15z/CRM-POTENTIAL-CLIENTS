import Link from "next/link";
import { inArray } from "drizzle-orm";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { Send } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { MessageCard } from "@/components/message-card";
import { findMarket } from "@/lib/scoring/markets";
import { money, relDate } from "@/lib/ui";
import { listOutreach } from "@/lib/outreach/list";

export default async function OutreachPage({ searchParams }: PageProps<"/outreach">) {
  const user = await requireUser();
  const sp = await searchParams;
  const tab = sp.tab === "sent" ? "sent" : "pending";
  const db = await getDb();
  const { groups, rows, total, page, pages, q } = await listOutreach(db, user.uid, { tab, q: typeof sp.q === "string" ? sp.q : "", page: Number(sp.page) || 1 });
  const proposalIds = [...new Set(rows.map((r) => r.m.proposalId).filter(Boolean))] as string[];
  const props = proposalIds.length ? await db.select().from(schema.proposals).where(inArray(schema.proposals.id, proposalIds)) : [];
  const propById = new Map(props.map((p) => [p.id, p]));
  const smtp = !!process.env.SMTP_HOST;
  const href = (patch: { page?: number }) => {
    const p = new URLSearchParams();
    if (tab === "sent") p.set("tab", "sent");
    if (q) p.set("q", q);
    if (patch.page && patch.page > 1) p.set("page", String(patch.page));
    const s = p.toString();
    return s ? `/outreach?${s}` : "/outreach";
  };

  return (
    <div className="fade-in">
      <PageHeader icon={Send} eyebrow="Crecimiento" title="Outreach" sub="Nada se envía sin tu aprobación y tu clic. Edita, aprueba y envía mensaje por mensaje." actions={<div className="flex rounded-md border border-line p-0.5 text-[13px]"><Link href="/outreach" className={`rounded px-2.5 py-1 ${tab === "pending" ? "bg-sunken font-medium" : "text-muted"}`}>Por revisar</Link><Link href="/outreach?tab=sent" className={`rounded px-2.5 py-1 ${tab === "sent" ? "bg-sunken font-medium" : "text-muted"}`}>Enviados</Link></div>} />
      {!smtp && tab === "pending" && <p className="mb-4 rounded-md border border-line bg-sunken px-3 py-2 text-xs text-muted">SMTP no está configurado: para correo usa <b>Copiar</b> y envíalo desde tu buzón, luego <b>Marcar enviado</b>. También puedes enviar los contactos a Sellbird desde Prospectos (aprobación en Sellbird).</p>}
      <form className="mb-4 flex items-center gap-2" action="/outreach">
        {tab === "sent" && <input type="hidden" name="tab" value="sent" />}
        <input name="q" defaultValue={q} placeholder="Buscar empresa o correo…" className="input max-w-sm" />
        <button className="btn">Buscar</button>
        {q && <Link className="text-[13px] text-muted hover:underline" href={href({})}>Limpiar</Link>}
        <span className="ml-auto text-[13px] text-muted">{total} {total === 1 ? "empresa" : "empresas"}</span>
      </form>
      {groups.length === 0 && <div className="card px-4 py-10 text-center text-[13px] text-muted">{q ? <>Ningún mensaje coincide con «{q}».</> : tab === "pending" ? <>No hay mensajes por revisar. Genera una propuesta desde la ficha de una empresa o desde <Link className="text-accent" href="/prospects?min=50">tus mejores prospectos</Link>.</> : "Aún no hay mensajes enviados."}</div>}
      <div className="space-y-4">
        {groups.map((list) => {
          const co = list[0].company;
          const p = list[0].m.proposalId ? propById.get(list[0].m.proposalId) : undefined;
          const market = findMarket(co.country);
          return (
            <section key={co.id} className="card">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
                <div><Link href={`/companies/${co.id}`} className="font-semibold hover:underline">{co.name}</Link><span className="ml-2 text-xs text-muted">{co.country ?? "—"} · score {co.score}</span>{co.dnc && <span className="chip ml-2 bg-bad-soft text-bad">No contactar</span>}{co.lastContactAt && tab === "pending" && <span className="chip ml-2 bg-warn-soft text-warn">Ya contactado {relDate(co.lastContactAt)}: usa el seguimiento, no un primer mensaje</span>}</div>
                {p && <span className="text-xs text-muted">{p.service} · <span className="tabular">{money(p.priceMin ?? 0, p.currency)}–{money(p.priceMax ?? 0, p.currency)}</span> · {p.timelineWeeks}</span>}
              </header>
              {market && tab === "pending" && <p className="border-b border-line bg-sunken/50 px-4 py-1.5 text-[11px] text-muted">Normativa ({market.name}): {market.notes} No es asesoría legal.</p>}
              <div className="grid gap-3 p-3 lg:grid-cols-2">
                {list.map(({ m }) => <MessageCard key={m.id} m={{ id: m.id, channel: m.channel, language: m.language, subject: m.subject, body: m.body, toAddress: m.toAddress, status: m.status, sentAt: m.sentAt?.toISOString() ?? null, sentVia: m.sentVia, generatedBy: m.generatedBy }} smtp={smtp} phone={co.phone} blocked={co.dnc} />)}
              </div>
            </section>
          );
        })}
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-between text-[13px] text-muted">
          <span>Página {page} de {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className="btn" href={href({ page: page - 1 })}>Anterior</Link>}
            {page < pages && <Link className="btn" href={href({ page: page + 1 })}>Siguiente</Link>}
          </div>
        </div>
      )}
    </div>
  );
}

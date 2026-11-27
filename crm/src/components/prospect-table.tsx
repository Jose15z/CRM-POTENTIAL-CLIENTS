"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ExternalLink, ArrowDown, ArrowUp } from "lucide-react";
import { STAGE_LABEL, relDate } from "@/lib/ui";
import { STAGES, type Stage } from "@/lib/stages";
import { Avatar, EmailChip, ScoreBadge, StageChip, WebChip } from "@/components/ui";
import { deleteCompanies, bulkStage, queueSellbirdImport } from "@/app/actions";
import { sector } from "@/lib/scoring/sectors";
import { AnalyzePending } from "@/components/analyze-pending";

export type Row = { id: string; name: string; country: string | null; city: string | null; industryKey: string | null; website: string | null; websiteStatus: string; need: string | null; contactName: string | null; email: string | null; emailStatus: string | null; score: number; stage: Stage; lastContactAt: string | null; nextAction: string | null; doNotContact: boolean };

function H({ k, children, className = "", sortLinks, sort, dir }: { k?: string; children: React.ReactNode; className?: string; sortLinks: Record<string, string>; sort: string; dir: string }) {
  return (
    <th className={`whitespace-nowrap px-2.5 py-2 text-left text-xs font-medium text-muted ${className}`}>
      {k ? <Link href={sortLinks[k]} className="inline-flex items-center gap-0.5 hover:text-fg">{children}{sort === k && (dir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}</Link> : children}
    </th>
  );
}

export function ProspectTable({ rows, sort, dir, sortLinks }: { rows: Row[]; sort: string; dir: string; sortLinks: Record<string, string> }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const all = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.ok ? r.message ?? "Hecho" : r.error ?? "Error" });
      if (r.ok) { setSel(new Set()); router.refresh(); }
    });
  const ids = [...sel];
  return (
    <div>
      {(sel.size > 0 || msg) && (
        <div className="scale-in sticky top-14 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel/95 px-3 py-2 shadow-md backdrop-blur md:top-3">
          {sel.size > 0 && <>
            <span className="text-[13px] font-medium">{sel.size} seleccionadas</span>
            <select className="input w-auto" defaultValue="" disabled={pending} onChange={(e) => { const v = e.target.value as Stage; e.target.value = ""; if (v) run(() => bulkStage(ids, v)); }}>
              <option value="">Mover a etapa…</option>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
            </select>
            <a className="btn" href={`/api/export?dnc=1&ids=${ids.join(",")}`}>Exportar CSV</a>
            <button className="btn" disabled={pending} onClick={() => run(() => queueSellbirdImport(ids))}>Enviar a Sellbird</button>
            <AnalyzePending key={`a${ids.join()}`} pending={0} ids={ids} />
            <AnalyzePending key={`c${ids.join()}`} pending={0} ids={ids} kind="contacts" />
            <button className="btn-danger" disabled={pending} onClick={() => { if (confirm(`¿Eliminar ${sel.size} empresas y todo su historial? No se puede deshacer.`)) run(() => deleteCompanies(ids)); }}>Eliminar</button>
          </>}
          {msg && <span className={`ml-auto text-xs ${msg.ok ? "text-good" : "text-bad"}`} role="status">{msg.text}</span>}
        </div>
      )}
      <div className="card max-h-[calc(100dvh-280px)] overflow-auto">
        <table className="w-full min-w-[1100px] text-[13px]">
          <thead className="sticky top-0 z-[1] border-b border-line bg-panel-2">
            <tr>
              <th className="w-8 px-2.5"><input type="checkbox" aria-label="Seleccionar todo" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} /></th>
              <H sortLinks={sortLinks} sort={sort} dir={dir} k="name">Empresa</H><H sortLinks={sortLinks} sort={sort} dir={dir} k="country">País</H><H sortLinks={sortLinks} sort={sort} dir={dir}>Industria</H><H sortLinks={sortLinks} sort={sort} dir={dir}>Web</H><H sortLinks={sortLinks} sort={sort} dir={dir}>Necesidad</H><H sortLinks={sortLinks} sort={sort} dir={dir}>Contacto</H><H sortLinks={sortLinks} sort={sort} dir={dir}>Email</H><H sortLinks={sortLinks} sort={sort} dir={dir} k="score">Score</H><H sortLinks={sortLinks} sort={sort} dir={dir} k="stage">Etapa</H><H sortLinks={sortLinks} sort={sort} dir={dir} k="last">Último contacto</H><H sortLinks={sortLinks} sort={sort} dir={dir} k="next">Próxima acción</H>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && <tr><td colSpan={12} className="px-3 py-10 text-center text-muted">Sin resultados. Ajusta los filtros o <Link className="text-accent" href="/discover">descubre empresas</Link>.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className={`transition-colors hover:bg-sunken/60 ${sel.has(r.id) ? "bg-accent-soft/50" : ""} ${r.doNotContact ? "opacity-60" : ""}`}>
                <td className="px-2.5"><input type="checkbox" aria-label={`Seleccionar ${r.name}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>
                <td className="max-w-[260px] px-2.5 py-2.5"><Link href={`/companies/${r.id}`} className="flex items-center gap-2.5"><Avatar name={r.name} size={30} /><span className="min-w-0"><span className="block truncate font-medium hover:underline">{r.name}</span><span className="block truncate text-xs text-faint">{r.city ?? ""}</span></span></Link></td>
                <td className="px-2.5 whitespace-nowrap">{r.country ?? "—"}</td>
                <td className="max-w-[140px] truncate px-2.5 text-muted">{sector(r.industryKey).label}</td>
                <td className="px-2.5"><div className="flex items-center gap-1.5"><WebChip status={r.websiteStatus} />{r.website && <a href={r.website} target="_blank" rel="noopener noreferrer nofollow" className="text-faint hover:text-fg" aria-label="Abrir sitio"><ExternalLink size={12} /></a>}</div></td>
                <td className="max-w-[220px] truncate px-2.5 text-muted" title={r.need ?? ""}>{r.need ?? "—"}</td>
                <td className="max-w-[140px] truncate px-2.5">{r.contactName ?? <span className="text-faint">—</span>}</td>
                <td className="max-w-[200px] px-2.5"><div className="truncate">{r.email ?? <span className="text-faint">—</span>}</div>{r.emailStatus && r.email && <EmailChip status={r.emailStatus} />}</td>
                <td className="px-2.5 whitespace-nowrap"><ScoreBadge score={r.score} /></td>
                <td className="px-2.5"><StageChip stage={r.stage} /></td>
                <td className="px-2.5 whitespace-nowrap text-muted">{relDate(r.lastContactAt)}</td>
                <td className="max-w-[200px] truncate px-2.5 text-muted" title={r.nextAction ?? ""}>{r.doNotContact ? <span className="text-bad">No contactar</span> : r.nextAction ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { facetValues, findDuplicateGroups, parseFilters, queryProspects } from "@/lib/prospects";
import { PageHeader } from "@/components/ui";
import { Building2, Download, Plus, CopyCheck, SlidersHorizontal } from "lucide-react";
import { ProspectTable } from "@/components/prospect-table";
import { AnalyzePending } from "@/components/analyze-pending";
import { countUnaudited, countContactPending, countDeletableNoContact } from "@/lib/prospects";
import { DeleteNoContact } from "@/components/delete-no-contact";
import { SECTORS } from "@/lib/scoring/sectors";
import { STAGES } from "@/lib/db/schema";
import { STAGE_LABEL } from "@/lib/ui";

// Bulk analysis runs one small batch per request.
export const maxDuration = 60;

export default async function ProspectsPage({ searchParams }: PageProps<"/prospects">) {
  const user = await requireUser();
  const sp = await searchParams;
  const f = parseFilters(sp);
  const db = await getDb();
  const [{ rows, total }, facets, unaudited, contactPending] = await Promise.all([queryProspects(db, user.uid, f), facetValues(db, user.uid), countUnaudited(db, user.uid), countContactPending(db, user.uid)]);
  const deletable = f.contact === "none" ? await countDeletableNoContact(db, user.uid) : 0;
  const dupes = sp.view === "duplicates" ? await findDuplicateGroups(db, user.uid) : null;
  const pages = Math.max(1, Math.ceil(total / f.per!));
  const qs = (patch: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v !== undefined && v !== "" && typeof v !== "object") p.set(k, String(v));
    return `?${p.toString()}`;
  };
  const exportHref = `/api/export${qs({ page: undefined })}`;
  return (
    <div className="fade-in">
      <PageHeader icon={Building2} eyebrow="Ventas" title="Prospectos" sub={`${total} empresas con los filtros actuales`} actions={<><AnalyzePending pending={unaudited} /><AnalyzePending kind="contacts" pending={contactPending} /><Link className="btn" href={qs({ view: sp.view === "duplicates" ? undefined : "duplicates" })}><CopyCheck size={14} />{sp.view === "duplicates" ? "Ocultar duplicados" : "Posibles duplicados"}</Link><a className="btn" href={exportHref}><Download size={14} />Exportar CSV</a><Link className="btn-primary" href="/prospects/new"><Plus size={14} />Nueva empresa</Link></>} />

      <form className="card mb-4 grid grid-cols-2 gap-2 p-3 md:grid-cols-4 2xl:grid-cols-8" action="/prospects">
        <div className="col-span-full -mb-0.5 flex items-center gap-1.5 text-xs font-medium text-muted"><SlidersHorizontal size={13} />Filtros</div>
        <input name="q" defaultValue={f.q} placeholder="Buscar empresa, ciudad, web…" className="input col-span-2" />
        <select name="country" defaultValue={f.country ?? ""} className="input"><option value="">Todos los países</option>{facets.countries.map((c) => <option key={c}>{c}</option>)}</select>
        <select name="industry" defaultValue={f.industry ?? ""} className="input"><option value="">Todas las industrias</option>{SECTORS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
        <select name="web" defaultValue={f.web ?? ""} className="input"><option value="">Estado web: todos</option><option value="none">Sin web</option><option value="poor">Deficiente / desactualizada</option><option value="ok">Correcta</option><option value="unknown">Sin analizar</option></select>
        <select name="stage" defaultValue={f.stage ?? ""} className="input"><option value="">Todas las etapas</option><option value="open">Abiertas</option>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select>
        <select name="min" defaultValue={f.min?.toString() ?? ""} className="input"><option value="">Cualquier score</option><option value="85">85+ máxima</option><option value="70">70+ muy interesante</option><option value="50">50+ potencial</option></select>
        <select name="contact" defaultValue={f.contact ?? ""} className="input"><option value="">Contacto: todos</option><option value="any">Con algún contacto</option><option value="none">Sin ningún contacto</option></select>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-xs text-muted"><input type="checkbox" name="verified" value="1" defaultChecked={f.verified} />Email verificado</label>
          <button className="btn-primary ml-auto">Filtrar</button>
        </div>
      </form>

      {f.contact === "none" && <DeleteNoContact count={deletable} pendingSearch={contactPending} />}

      {dupes && (
        <div className="card mb-3 p-3">
          <h2 className="section-title mb-2">Posibles duplicados ({dupes.length} grupos)</h2>
          {dupes.length === 0 ? <p className="text-[13px] text-muted">No se detectaron duplicados por nombre o teléfono.</p> : (
            <ul className="space-y-1.5 text-[13px]">{dupes.map((g, i) => <li key={i} className="flex flex-wrap gap-2">{g.map((c) => <Link key={c.id} href={`/companies/${c.id}`} className="chip bg-sunken text-fg hover:underline">{c.name} · {c.city ?? c.country ?? "—"}</Link>)}</li>)}</ul>
          )}
        </div>
      )}

      <ProspectTable rows={rows.map((r) => ({ id: r.id, name: r.name, country: r.country, city: r.city, industryKey: r.industryKey, website: r.website, websiteStatus: r.websiteStatus, need: r.research?.problems?.[0] ?? r.research?.whyNeedsWebsite ?? r.serviceOffered ?? null, contactName: r.contact?.name ?? null, email: r.contact?.email ?? r.email ?? null, emailStatus: r.contact?.emailStatus ?? (r.email ? "unverified" : null), score: r.score, stage: r.stage, lastContactAt: r.lastContactAt?.toISOString() ?? null, nextAction: r.nextAction, doNotContact: r.doNotContact }))} sort={f.sort!} dir={f.dir!} sortLinks={Object.fromEntries(["name", "country", "score", "stage", "last", "next"].map((k) => [k, qs({ sort: k, dir: f.sort === k && f.dir === "desc" ? "asc" : "desc", page: 1 })]))} />

      <div className="mt-3 flex items-center justify-between text-[13px] text-muted">
        <span>Página {f.page} de {pages}</span>
        <div className="flex gap-2">
          {f.page! > 1 && <Link className="btn" href={qs({ page: f.page! - 1 })}>Anterior</Link>}
          {f.page! < pages && <Link className="btn" href={qs({ page: f.page! + 1 })}>Siguiente</Link>}
        </div>
      </div>
    </div>
  );
}

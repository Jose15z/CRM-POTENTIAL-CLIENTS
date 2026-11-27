"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, SlidersHorizontal, MapPin, Phone, Mail, Store, CopyX, RotateCcw, ArrowUpDown } from "lucide-react";
import { runDiscovery, importDiscovered } from "@/app/actions";
import type { DiscoveredBusiness } from "@/lib/discovery/osm";

type Res = DiscoveredBusiness & { duplicate: boolean };
type Web = "all" | "none" | "with";
type Sort = "osm" | "name" | "contact" | "sector";

const DEFAULTS = { web: "all" as Web, requirePhone: false, requireEmail: false, excludeChains: true, excludeDuplicates: false, keyword: "", radiusKm: null as number | null };
const RADII: { v: number | null; label: string }[] = [
  { v: null, label: "Toda la ciudad" },
  { v: 2, label: "2 km del centro" },
  { v: 5, label: "5 km del centro" },
  { v: 10, label: "10 km del centro" },
  { v: 25, label: "25 km del centro" },
];
const contactScore = (r: Res) => (r.email ? 2 : 0) + (r.phone ? 1 : 0) + (r.address ? 0.5 : 0);
const fold = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function Toggle({ on, onChange, icon: Icon, children }: { on: boolean; onChange: (v: boolean) => void; icon: typeof Phone; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={() => onChange(!on)} className={`chip border px-2.5 py-1.5 text-xs transition-colors ${on ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:text-fg"}`}>
      <Icon size={13} />
      {children}
    </button>
  );
}

function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { v: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-line bg-sunken p-0.5">
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)} className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${value === o.v ? "bg-panel text-fg shadow-sm" : "text-muted hover:text-fg"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function DiscoverForm({ sectors }: { sectors: { key: string; label: string; potential: number }[] }) {
  const [city, setCity] = useState("");
  const [chosen, setChosen] = useState<string[]>(["clinic"]);
  const [limit, setLimit] = useState(50);
  const [f, setF] = useState(DEFAULTS);
  const set = <K extends keyof typeof DEFAULTS>(k: K, v: (typeof DEFAULTS)[K]) => setF((x) => ({ ...x, [k]: v }));
  const [analyze, setAnalyze] = useState(true);
  const [results, setResults] = useState<Res[] | null>(null);
  const [area, setArea] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  // Result-table filters (client side, instant)
  const [q, setQ] = useState("");
  const [sectorView, setSectorView] = useState("all");
  const [webView, setWebView] = useState<Web>("all");
  const [onlyNew, setOnlyNew] = useState(false);
  const [sort, setSort] = useState<Sort>("osm");

  const active = Object.entries(f).filter(([k, v]) => v !== DEFAULTS[k as keyof typeof DEFAULTS]).length;
  const label = (k: string) => sectors.find((s) => s.key === k)?.label ?? k;

  const visible = useMemo(() => {
    if (!results) return [];
    const needle = fold(q.trim());
    const list = results.filter(
      (r) =>
        (!needle || fold(`${r.name} ${r.address ?? ""} ${r.category}`).includes(needle)) &&
        (sectorView === "all" || r.sectorKey === sectorView) &&
        (webView === "all" || (webView === "none" ? !r.website : !!r.website)) &&
        (!onlyNew || !r.duplicate),
    );
    if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name, "es"));
    if (sort === "contact") list.sort((a, b) => contactScore(b) - contactScore(a));
    if (sort === "sector") list.sort((a, b) => a.sectorKey.localeCompare(b.sectorKey) || a.name.localeCompare(b.name, "es"));
    return list;
  }, [results, q, sectorView, webView, onlyNew, sort]);

  const search = () =>
    start(async () => {
      setMsg(null);
      const r = await runDiscovery({ city, sectors: chosen, limit, ...f });
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setResults(r.results);
      setArea(r.area);
      setQ("");
      setSectorView("all");
      setWebView("all");
      setOnlyNew(false);
      setSel(new Set(r.results.filter((x) => !x.duplicate).map((x) => x.osmId)));
    });
  const doImport = () =>
    start(async () => {
      const items = (results ?? []).filter((r) => sel.has(r.osmId)).map((r) => { const b: Partial<Res> = { ...r }; delete b.duplicate; return b as DiscoveredBusiness; });
      const r = await importDiscovered(items, analyze);
      setMsg({ ok: r.ok, text: r.ok ? r.message ?? "Importado" : r.error });
      if (r.ok) router.refresh();
    });

  const allVisibleSelected = visible.length > 0 && visible.every((r) => sel.has(r.osmId));
  const toggleVisible = (on: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      for (const r of visible) if (on) n.add(r.osmId); else n.delete(r.osmId);
      return n;
    });
  const resultSectors = results ? [...new Set(results.map((r) => r.sectorKey))] : [];

  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <div className="grid gap-3 p-4 sm:grid-cols-[1fr_170px_100px]">
          <div>
            <label className="label" htmlFor="city">Ciudad y país</label>
            <div className="relative">
              <MapPin size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
              <input id="city" className="input pl-8" value={city} onChange={(e) => setCity(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && city.trim().length >= 2 && chosen.length && !pending) search(); }} placeholder="p. ej. Múnich, Alemania · Lisboa · Dubai · o un país: Alemania" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="radius">Zona</label>
            <select id="radius" className="input" value={f.radiusKm ?? ""} onChange={(e) => set("radiusKm", e.target.value ? Number(e.target.value) : null)}>
              {RADII.map((r) => <option key={r.label} value={r.v ?? ""}>{r.label}</option>)}
            </select>
          </div>
          <div><label className="label" htmlFor="limit">Máximo</label><input id="limit" type="number" min={1} max={200} className="input" value={limit} onChange={(e) => setLimit(Math.max(1, Math.min(200, Number(e.target.value) || 1)))} /></div>
        </div>

        <fieldset className="px-4 pb-4" aria-labelledby="sectors-label">
          <div className="mb-1.5 flex items-center justify-between">
            <span id="sectors-label" className="label mb-0">Sectores <span className="text-faint">({chosen.length}/6)</span></span>
            {chosen.length > 0 && <button type="button" className="text-[11px] font-medium text-accent" onClick={() => setChosen([])}>Quitar todos</button>}
          </div>
          <div className="flex flex-wrap gap-1.5">{sectors.map((s) => {
            const on = chosen.includes(s.key);
            const full = !on && chosen.length >= 6;
            return <button type="button" key={s.key} aria-pressed={on} disabled={full} onClick={() => setChosen((c) => (on ? c.filter((x) => x !== s.key) : [...c, s.key]))} className={`chip border px-2 py-1 text-xs ${on ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:text-fg"} disabled:opacity-40`}>{s.label} <span className="text-faint">{s.potential}</span></button>;
          })}</div>
        </fieldset>

        <div className="border-t border-line bg-panel-2 px-4 py-3">
          <div className="mb-2.5 flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted"><SlidersHorizontal size={13} />Filtros de búsqueda{active > 0 && <span className="chip bg-accent-soft text-accent">{active}</span>}</p>
            {active > 0 && <button type="button" onClick={() => setF(DEFAULTS)} className="flex items-center gap-1 text-[11px] font-medium text-accent"><RotateCcw size={11} />Restablecer</button>}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted">Sitio web</span>
              <Segmented label="Sitio web" value={f.web} onChange={(v) => set("web", v)} options={[{ v: "all", label: "Todas" }, { v: "none", label: "Sin web" }, { v: "with", label: "Con web" }]} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Toggle on={f.requirePhone} onChange={(v) => set("requirePhone", v)} icon={Phone}>Con teléfono</Toggle>
              <Toggle on={f.requireEmail} onChange={(v) => set("requireEmail", v)} icon={Mail}>Con email</Toggle>
              <Toggle on={f.excludeChains} onChange={(v) => set("excludeChains", v)} icon={Store}>Sin cadenas ni franquicias</Toggle>
              <Toggle on={f.excludeDuplicates} onChange={(v) => set("excludeDuplicates", v)} icon={CopyX}>Ocultar las que ya están en el CRM</Toggle>
            </div>
            <div className="relative min-w-[200px] flex-1">
              <Search size={13} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
              <input aria-label="El nombre contiene" className="input py-1.5 pl-8 text-xs" value={f.keyword} maxLength={60} onChange={(e) => set("keyword", e.target.value)} placeholder="El nombre contiene… (p. ej. dental, abogados)" />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[11px] text-faint">«Con web» sirve para buscar sitios a rediseñar. Email y teléfono solo cuentan si están publicados en OpenStreetMap.</p>
            <button className="btn-primary shrink-0" disabled={pending || city.trim().length < 2 || !chosen.length} onClick={search}><Search size={14} />{pending && !results ? "Buscando…" : "Buscar"}</button>
          </div>
        </div>
      </div>

      {pending && !results && <p role="status" className="text-[13px] text-muted">Consultando OpenStreetMap… Si buscas un país entero se recorren sus ciudades principales; puede tardar hasta un minuto.</p>}
      {msg && <p role="status" className={`text-[13px] ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p>}

      {results && (
        <section className="card overflow-hidden">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <span className="text-[13px]">
              <b>{visible.length}</b>{visible.length !== results.length && <span className="text-muted"> de {results.length}</span>} resultados en <span className="text-muted">{area}</span>
            </span>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={analyze} onChange={(e) => setAnalyze(e.target.checked)} />Analizar sus sitios al importar</label>
              <button className="btn-primary" disabled={pending || sel.size === 0} onClick={doImport}>{pending ? "Importando…" : `Importar ${sel.size}`}</button>
            </div>
          </header>

          {results.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel-2 px-4 py-2">
              <div className="relative min-w-[180px] flex-1">
                <Search size={13} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
                <input aria-label="Filtrar resultados" className="input py-1.5 pl-8 text-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar por nombre, dirección o categoría" />
              </div>
              {resultSectors.length > 1 && (
                <select aria-label="Sector" className="input !w-auto py-1.5 text-xs" value={sectorView} onChange={(e) => setSectorView(e.target.value)}>
                  <option value="all">Todos los sectores</option>
                  {resultSectors.map((k) => <option key={k} value={k}>{label(k)} ({results.filter((r) => r.sectorKey === k).length})</option>)}
                </select>
              )}
              <Segmented label="Web en resultados" value={webView} onChange={setWebView} options={[{ v: "all", label: "Todas" }, { v: "none", label: `Sin web (${results.filter((r) => !r.website).length})` }, { v: "with", label: "Con web" }]} />
              {results.some((r) => r.duplicate) && <Toggle on={onlyNew} onChange={setOnlyNew} icon={CopyX}>Solo nuevas</Toggle>}
              <label className="flex items-center gap-1.5 text-xs text-muted">
                <ArrowUpDown size={13} />
                <select aria-label="Ordenar" className="input !w-auto py-1.5 text-xs" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                  <option value="osm">Orden de búsqueda</option>
                  <option value="contact">Más datos de contacto</option>
                  <option value="name">Nombre A–Z</option>
                  <option value="sector">Sector</option>
                </select>
              </label>
            </div>
          )}

          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead className="sticky top-0 z-10 bg-panel text-left text-xs text-muted"><tr><th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Seleccionar visibles" checked={allVisibleSelected} onChange={(e) => toggleVisible(e.target.checked)} /></th><th className="font-medium">Nombre</th><th className="font-medium">Sector</th><th className="font-medium">Web</th><th className="font-medium">Contacto público</th><th className="font-medium">Dirección</th></tr></thead>
              <tbody className="divide-y divide-line">{visible.map((r) => (
                <tr key={r.osmId} className={`hover:bg-sunken/60 ${r.duplicate ? "opacity-50" : ""}`}>
                  <td className="px-3"><input type="checkbox" aria-label={r.name} checked={sel.has(r.osmId)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(r.osmId)) n.delete(r.osmId); else n.add(r.osmId); return n; })} /></td>
                  <td className="py-1.5"><a className="font-medium hover:underline" href={r.sourceUrl} target="_blank" rel="noopener noreferrer">{r.name}</a>{r.duplicate && <span className="chip ml-1.5 bg-sunken text-muted">Ya en CRM</span>}{r.city && <span className="block text-[11px] text-faint">{r.city}</span>}</td>
                  <td className="text-muted"><span className="block">{label(r.sectorKey)}</span><span className="block text-[11px] text-faint">{r.category}</span></td>
                  <td>{r.website ? <a className="text-accent hover:underline" href={r.website} target="_blank" rel="noopener noreferrer nofollow">{r.website.replace(/^https?:\/\/(www\.)?/, "").slice(0, 30)}</a> : <span className="chip bg-bad-soft text-bad">Sin web</span>}</td>
                  <td className="text-muted">{[r.phone, r.email].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="max-w-[220px] truncate text-muted">{r.address ?? "—"}</td>
                </tr>
              ))}</tbody>
            </table>
            {visible.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-muted">{results.length ? "Ningún resultado coincide con estos filtros." : "Sin resultados. Prueba con menos filtros, otra zona u otros sectores."}</p>}
          </div>
          <p className="border-t border-line px-4 py-2 text-xs text-faint">© colaboradores de OpenStreetMap. «Sin web» en OSM no prueba que no exista: el análisis y la verificación manual lo confirman antes de puntuar al máximo.</p>
        </section>
      )}
    </div>
  );
}

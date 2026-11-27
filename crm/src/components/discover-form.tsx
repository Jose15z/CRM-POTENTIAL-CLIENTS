"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { runDiscovery, importDiscovered } from "@/app/actions";
import type { DiscoveredBusiness } from "@/lib/discovery/osm";

type Res = DiscoveredBusiness & { duplicate: boolean };

export function DiscoverForm({ sectors }: { sectors: { key: string; label: string; potential: number }[] }) {
  const [city, setCity] = useState("");
  const [chosen, setChosen] = useState<string[]>(["clinic"]);
  const [limit, setLimit] = useState(50);
  const [noWeb, setNoWeb] = useState(false);
  const [analyze, setAnalyze] = useState(true);
  const [results, setResults] = useState<Res[] | null>(null);
  const [area, setArea] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const search = () =>
    start(async () => {
      setMsg(null);
      const r = await runDiscovery({ city, sectors: chosen, limit, onlyWithoutWebsite: noWeb });
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setResults(r.results);
      setArea(r.area);
      setSel(new Set(r.results.filter((x) => !x.duplicate).map((x) => x.osmId)));
    });
  const doImport = () =>
    start(async () => {
      const items = (results ?? []).filter((r) => sel.has(r.osmId)).map((r) => { const b: Partial<Res> = { ...r }; delete b.duplicate; return b as DiscoveredBusiness; });
      const r = await importDiscovered(items, analyze);
      setMsg({ ok: r.ok, text: r.ok ? r.message ?? "Importado" : r.error });
      if (r.ok) router.refresh();
    });
  return (
    <div className="space-y-4">
      <div className="card grid gap-3 p-4 md:grid-cols-[1fr_auto]">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
            <div><label className="label" htmlFor="city">Ciudad y país</label><input id="city" className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="p. ej. Múnich, Alemania · Lisboa · Dubai · o un país: Alemania" /></div>
            <div><label className="label" htmlFor="limit">Máximo</label><input id="limit" type="number" min={1} max={200} className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value))} /></div>
          </div>
          <fieldset>
            <legend className="label">Sectores (hasta 6)</legend>
            <div className="flex flex-wrap gap-1.5">{sectors.map((s) => {
              const on = chosen.includes(s.key);
              return <button type="button" key={s.key} aria-pressed={on} onClick={() => setChosen((c) => (on ? c.filter((x) => x !== s.key) : c.length < 6 ? [...c, s.key] : c))} className={`chip border px-2 py-1 text-xs ${on ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:text-fg"}`}>{s.label} <span className="text-faint">{s.potential}</span></button>;
            })}</div>
          </fieldset>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={noWeb} onChange={(e) => setNoWeb(e.target.checked)} />Solo sin sitio web registrado en OSM</label>
        </div>
        <div className="flex items-end"><button className="btn-primary w-full justify-center md:w-auto" disabled={pending || city.trim().length < 2 || !chosen.length} onClick={search}>{pending && !results ? "Buscando…" : "Buscar"}</button></div>
      </div>
      {pending && !results && <p role="status" className="text-[13px] text-muted">Consultando OpenStreetMap… Si buscas un país entero se recorren sus ciudades principales; puede tardar hasta un minuto.</p>}
      {msg && <p role="status" className={`text-[13px] ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p>}
      {results && (
        <section className="card">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <span className="text-[13px]"><b>{results.length}</b> resultados en {area}</span>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={analyze} onChange={(e) => setAnalyze(e.target.checked)} />Analizar sus sitios al importar</label>
              <button className="btn-primary" disabled={pending || sel.size === 0} onClick={doImport}>{pending ? "Importando…" : `Importar ${sel.size}`}</button>
            </div>
          </header>
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead className="sticky top-0 bg-panel text-left text-xs text-muted"><tr><th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Todos" checked={results.length > 0 && sel.size === results.length} onChange={(e) => setSel(e.target.checked ? new Set(results.map((r) => r.osmId)) : new Set())} /></th><th className="font-medium">Nombre</th><th className="font-medium">Categoría</th><th className="font-medium">Web</th><th className="font-medium">Contacto público</th><th className="font-medium">Dirección</th></tr></thead>
              <tbody className="divide-y divide-line">{results.map((r) => (
                <tr key={r.osmId} className={r.duplicate ? "opacity-50" : ""}>
                  <td className="px-3"><input type="checkbox" aria-label={r.name} checked={sel.has(r.osmId)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(r.osmId)) n.delete(r.osmId); else n.add(r.osmId); return n; })} /></td>
                  <td className="py-1.5"><a className="font-medium hover:underline" href={r.sourceUrl} target="_blank" rel="noopener noreferrer">{r.name}</a>{r.duplicate && <span className="chip ml-1.5 bg-sunken text-muted">Ya en CRM</span>}</td>
                  <td className="text-muted">{r.category}</td>
                  <td>{r.website ? <a className="text-accent hover:underline" href={r.website} target="_blank" rel="noopener noreferrer nofollow">{r.website.replace(/^https?:\/\/(www\.)?/, "").slice(0, 30)}</a> : <span className="chip bg-bad-soft text-bad">Sin web</span>}</td>
                  <td className="text-muted">{[r.phone, r.email].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="max-w-[220px] truncate text-muted">{r.address ?? "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="border-t border-line px-4 py-2 text-xs text-faint">© colaboradores de OpenStreetMap. «Sin web» en OSM no prueba que no exista: el análisis y la verificación manual lo confirman antes de puntuar al máximo.</p>
        </section>
      )}
    </div>
  );
}

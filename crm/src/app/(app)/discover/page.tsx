import { requireUser } from "@/lib/auth/session";
import { Compass } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { DiscoverForm } from "@/components/discover-form";
import { SECTORS } from "@/lib/scoring/sectors";

// Country searches query several cities in turn.
export const maxDuration = 60;
import { MARKETS } from "@/lib/scoring/markets";

export default async function DiscoverPage() {
  await requireUser();
  const markets = [...MARKETS].sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
  return (
    <div className="fade-in">
      <PageHeader icon={Compass} eyebrow="Crecimiento" title="Descubrir empresas" sub="Búsqueda gratuita en OpenStreetMap por ciudad y sector. Las que ya están en el CRM se marcan como duplicadas." />
      <DiscoverForm sectors={SECTORS.filter((s) => s.osm.length).map((s) => ({ key: s.key, label: s.label, potential: s.potential }))} />
      <section className="card mt-6 overflow-x-auto">
        <h2 className="section-title border-b border-line px-4 py-2.5">Mercados de referencia (estimaciones)</h2>
        <table className="w-full min-w-[820px] text-[13px]">
          <thead className="text-left text-xs text-muted"><tr><th className="px-4 py-2 font-medium">Mercado</th><th className="font-medium">Nivel</th><th className="font-medium">Idioma</th><th className="font-medium">Precio local típico (USD)</th><th className="font-medium">Competencia</th><th className="font-medium">Facilidad de contacto</th><th className="pr-4 font-medium">Notas</th></tr></thead>
          <tbody className="divide-y divide-line">{markets.map((m) => <tr key={m.code}><td className="px-4 py-1.5 font-medium">{m.name}</td><td>{m.tier}</td><td>{m.language}</td><td className="tabular">{m.localPriceUsd[0].toLocaleString()}–{m.localPriceUsd[1].toLocaleString()}</td><td>{m.competition}</td><td>{m.contactEase}</td><td className="pr-4 text-xs text-muted">{m.notes}</td></tr>)}</tbody>
        </table>
        <p className="px-4 py-2 text-xs text-faint">Datos de mapa © colaboradores de OpenStreetMap (ODbL). Las notas normativas son orientativas y no constituyen asesoría legal.</p>
      </section>
    </div>
  );
}

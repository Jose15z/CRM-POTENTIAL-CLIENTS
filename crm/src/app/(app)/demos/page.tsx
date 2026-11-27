import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { MonitorSmartphone } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { ActionButton } from "@/components/action-button";
import { setDemoVisibility, captureDemo } from "@/app/actions";
import { shortDate } from "@/lib/ui";

export default async function DemosPage() {
  const user = await requireUser();
  const db = await getDb();
  const rows = await db
    .select({ d: schema.demos, company: { id: schema.companies.id, name: schema.companies.name, country: schema.companies.country } })
    .from(schema.demos).innerJoin(schema.companies, eq(schema.companies.id, schema.demos.companyId))
    .where(eq(schema.companies.ownerId, user.uid)).orderBy(desc(schema.demos.createdAt));
  const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") ?? "";
  return (
    <div className="fade-in">
      <PageHeader icon={MonitorSmartphone} eyebrow="Crecimiento" title="Demos" sub={`${rows.length} demos. Las privadas solo las ves tú; "Activar enlace" permite compartirlas con el prospecto.`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(({ d, company }) => {
          const thumb = d.screenshots.find((s) => s.label.includes("escritorio")) ?? d.screenshots[0];
          return (
            <article key={d.id} className="card overflow-hidden">
              <a href={`/d/${d.shareToken}`} target="_blank" rel="noopener" className="block aspect-[16/10] overflow-hidden border-b border-line bg-sunken">
                {thumb ? <img src={thumb.url} alt={`Vista de la demo para ${company.name}`} loading="lazy" className="h-full w-full object-cover object-top" /> : <div className="grid h-full place-items-center text-xs text-faint">Sin capturas todavía</div>}
              </a>
              <div className="space-y-2 p-3">
                <div className="flex items-start justify-between gap-2"><Link href={`/companies/${company.id}`} className="font-medium hover:underline">{company.name}</Link><span className={`chip ${d.visibility === "link" ? "bg-accent-soft text-accent" : "bg-sunken text-muted"}`}>{d.visibility === "link" ? "Compartible" : "Privada"}</span></div>
                <p className="text-xs text-muted">{d.legacyPath ? "Demo original" : `Plantilla ${d.template}`} · {company.country ?? "—"} · {shortDate(d.createdAt)} · {d.screenshots.length} capturas</p>
                {d.visibility === "link" && <input readOnly className="input font-mono text-[11px]" value={`${base}/d/${d.shareToken}`} aria-label="Enlace para compartir" />}
                <div className="flex flex-wrap gap-2">
                  <ActionButton action={setDemoVisibility.bind(null, d.id, d.visibility === "link" ? "private" : "link")} label={d.visibility === "link" ? "Hacer privada" : "Activar enlace"} />
                  {!d.legacyPath && <ActionButton action={captureDemo.bind(null, d.id)} label="Capturas" pendingLabel="Capturando…" />}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

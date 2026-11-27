import { apiUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { parseFilters, queryProspects } from "@/lib/prospects";
import { STAGE_LABEL } from "@/lib/ui";
import { sector } from "@/lib/scoring/sectors";

const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // CSV injection guard
  return `"${s.replace(/"/g, '""')}"`;
};

export async function GET(req: Request) {
  const user = await apiUser();
  if (!user) return new Response("unauthorized", { status: 401 });
  const url = new URL(req.url);
  const sp = Object.fromEntries(url.searchParams.entries());
  const ids = url.searchParams.get("ids")?.split(",").filter(Boolean);
  const db = await getDb();
  const { rows } = await queryProspects(db, user.uid, { ...parseFilters(sp), dnc: true }, { all: true });
  const list = ids?.length ? rows.filter((r) => ids.includes(r.id)) : rows;
  const head = ["Empresa", "País", "Ciudad", "Industria", "Sitio web", "Estado web", "Necesidad", "Contacto", "Cargo", "Email", "Verificación", "Teléfono", "Score", "Etapa", "Último contacto", "Próxima acción", "No contactar"];
  const lines = list.map((r) => [r.name, r.country, r.city, sector(r.industryKey).label, r.website, r.websiteStatus, r.research?.problems?.[0] ?? r.research?.whyNeedsWebsite ?? "", r.contact?.name, r.contact?.title, r.contact?.email ?? r.email, r.contact?.emailStatus, r.phone, r.score, STAGE_LABEL[r.stage], r.lastContactAt?.toISOString().slice(0, 10), r.nextAction, r.doNotContact ? "sí" : ""].map(cell).join(","));
  const csv = "﻿" + [head.map(cell).join(","), ...lines].join("\n");
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="prospectos-${new Date().toISOString().slice(0, 10)}.csv"` } });
}

/**
 * Exports businesses from Overture Maps (free, open data; no key, no account) to a
 * file you upload in the CRM (Ajustes → Importar desde Overture Maps).
 *
 * DuckDB reads only the parts of Overture's public Parquet files that fall inside
 * the area, so nothing is downloaded in full. Runs on your machine, not on Vercel.
 *
 * Usage:
 *   npx tsx bridge/overture-export.ts --city Madrid --out madrid.json
 *   npx tsx bridge/overture-export.ts --city "Miami" --sectors clinic,law --min-confidence 0.7
 *   npx tsx bridge/overture-export.ts --bbox -3.80,40.35,-3.60,40.50 --area "Madrid centro"
 * Options:
 *   --city <name>          a main city of a CRM market, or any place Nominatim can find
 *   --bbox w,s,e,n         instead of --city
 *   --radius-km <n>        half-width of the box around the city (default 13)
 *   --sectors a,b          CRM sector keys (default: all except "other")
 *   --min-confidence <n>   0–1, Overture's existence confidence (default 0.6)
 *   --per-sector <n>       maximum places per sector, best confidence first (default 300)
 *   --include-chains       keep places that belong to a brand (excluded by default)
 *   --release <id>         Overture release, e.g. 2026-11-18.0 (default: latest)
 *   --out <file>           default overture-export.json
 */
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { DuckDBInstance } from "@duckdb/node-api";
import { MAJOR_CITIES, cityBox } from "../src/lib/discovery/cities";
import { SECTOR_TOKENS, mapOvertureRow, sectorSqlCase, type OverturePlace } from "../src/lib/discovery/overture";

const BUCKET = "overturemaps-us-west-2";
const argv = process.argv.slice(2);
const opt = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

async function latestRelease(): Promise<string> {
  const res = await fetch(`https://${BUCKET}.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/`, { signal: AbortSignal.timeout(20_000) });
  const ids = [...(await res.text()).matchAll(/<Prefix>release\/([^<]+)\/<\/Prefix>/g)].map((m) => m[1]).sort();
  if (!ids.length) throw new Error("No se pudo listar las versiones de Overture.");
  return ids[ids.length - 1];
}

/** Returns [w, s, e, n]. */
async function areaBox(): Promise<{ box: [number, number, number, number]; label: string }> {
  const bbox = opt("bbox");
  if (bbox) {
    const b = bbox.split(",").map(Number);
    if (b.length !== 4 || b.some((x) => !Number.isFinite(x))) throw new Error("--bbox debe ser w,s,e,n");
    return { box: b as [number, number, number, number], label: opt("area") ?? `bbox ${bbox}` };
  }
  const city = opt("city");
  if (!city) throw new Error("Indica --city o --bbox.");
  const half = Number(opt("radius-km") ?? 13) / 111;
  const known = Object.values(MAJOR_CITIES).flat().find((c) => fold(c.name) === fold(city.split(",")[0]));
  let center = known;
  if (!center) {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(city)}`, {
      headers: { "user-agent": process.env.OSM_USER_AGENT || "ProspectCRM/1.0 (self-hosted business directory research)" },
      signal: AbortSignal.timeout(20_000),
    });
    const [hit] = (await res.json()) as { lat: string; lon: string; name: string }[];
    if (!hit) throw new Error(`No encontré «${city}».`);
    center = { name: hit.name, lat: Number(hit.lat), lon: Number(hit.lon) };
  }
  const [s, w, n, e] = cityBox(center, half);
  return { box: [w, s, e, n], label: opt("area") ?? center.name };
}

async function main() {
  const all = SECTOR_TOKENS.map(([k]) => k);
  const sectors = (opt("sectors")?.split(",").map((s) => s.trim()) ?? all).filter((s) => all.includes(s));
  if (!sectors.length) throw new Error(`Sectores válidos: ${all.join(", ")}`);
  const minConf = Number(opt("min-confidence") ?? 0.6);
  const perSector = Math.min(Number(opt("per-sector") ?? 300), 2000);
  const chains = argv.includes("--include-chains");
  const out = opt("out") ?? "overture-export.json";
  const release = opt("release") ?? (await latestRelease());
  if (!/^[\w.-]+$/.test(release)) throw new Error("--release no válido");
  const { box, label } = await areaBox();
  const [w, s, e, n] = box;

  console.log(`[overture] ${release} · ${label} · ${sectors.join(", ")} · confianza ≥ ${minConf}`);
  const db = await DuckDBInstance.create(":memory:");
  const c = await db.connect();
  await c.run("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2';");
  const sql = `
    WITH p AS (
      SELECT id, names.primary AS name, ${sectorSqlCase(sectors)} AS sector, taxonomy.primary AS category,
             confidence, websites, phones, emails, socials,
             addresses[1].freeform AS freeform, addresses[1].locality AS locality, addresses[1].postcode AS postcode,
             addresses[1].region AS region, addresses[1].country AS country,
             ST_Y(ST_Centroid(geometry)) AS lat, ST_X(ST_Centroid(geometry)) AS lon,
             list_transform(sources, lambda x: x.dataset) AS datasets
      FROM read_parquet('s3://${BUCKET}/release/${release}/theme=places/type=place/*', hive_partitioning = 1)
      WHERE bbox.xmin BETWEEN ${w} AND ${e} AND bbox.ymin BETWEEN ${s} AND ${n}
        AND confidence >= ${minConf}
        AND coalesce(operating_status, 'open') = 'open'
        ${chains ? "" : "AND brand.names.primary IS NULL AND brand.wikidata IS NULL"}
    ), q AS (
      -- A name repeated across the area is a chain even when Overture has no brand for it.
      SELECT *, count(*) OVER (PARTITION BY lower(name)) AS same_name FROM p WHERE sector IS NOT NULL AND name IS NOT NULL
    )
    SELECT * EXCLUDE (same_name) FROM q ${chains ? "" : "WHERE same_name < 3"}
    QUALIFY row_number() OVER (PARTITION BY sector ORDER BY confidence DESC, len(websites) DESC NULLS LAST) <= ${perSector}`;
  const t = Date.now();
  const res = await c.runAndReadAll(sql);
  const rows = res.getRowObjectsJson() as unknown as Parameters<typeof mapOvertureRow>[0][];

  // Overture can list the same business twice (one per source): keep the most confident.
  const seen = new Set<string>();
  const places: OverturePlace[] = [];
  for (const r of rows.map((x) => ({ ...x, confidence: Number(x.confidence), lat: Number(x.lat), lon: Number(x.lon) })).sort((a, b) => b.confidence - a.confidence)) {
    const p = mapOvertureRow(r);
    if (!p) continue;
    const key = `${fold(p.name)}|${(p.phone ?? "").replace(/\D/g, "").slice(-9) || `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`}`;
    if (seen.has(key)) continue;
    seen.add(key);
    places.push(p);
  }
  const file = { source: "overture", batchId: randomUUID(), release, area: label, generatedAt: new Date().toISOString(), places };
  fs.writeFileSync(out, JSON.stringify(file), { mode: 0o600 });
  const count = (f: (p: OverturePlace) => unknown) => places.filter(f).length;
  console.log(`[overture] ${places.length} negocios en ${Math.round((Date.now() - t) / 1000)} s → ${out}`);
  console.log(`[overture] con web ${count((p) => p.website)} · teléfono ${count((p) => p.phone)} · email ${count((p) => p.email)}`);
  for (const k of sectors) console.log(`  ${k}: ${count((p) => p.sectorKey === k)}`);
}

main().catch((e) => {
  console.error("[overture] error:", e instanceof Error ? e.message : e);
  process.exit(1);
});

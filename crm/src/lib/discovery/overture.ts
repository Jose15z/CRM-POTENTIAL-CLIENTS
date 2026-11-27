/**
 * Overture Maps places (CDLA-Permissive-2.0; includes OpenStreetMap data, ODbL).
 * The export runs locally with DuckDB (bridge/overture-export.ts) and the file is
 * uploaded in Ajustes, so nothing heavy runs on the server.
 * Pure helpers only: shared by the export script, the importer and the tests.
 */
import { z } from "zod";

export const OVERTURE_ATTRIBUTION = "© Overture Maps Foundation · © OpenStreetMap contributors";

/** Overture taxonomy tokens (any level of `taxonomy.hierarchy`) per CRM sector, checked in this order. */
export const SECTOR_TOKENS: [string, string[]][] = [
  ["industrial", ["manufacturer"]],
  ["logistics", ["supplier_or_distributor", "shipping_or_delivery_service", "logistics_service", "freight_and_cargo_service", "courier_service", "moving_company"]],
  ["clinic", ["dental_clinic", "outpatient_care_facility", "specialized_medical_facility", "medical_service", "physical_therapy", "chiropractor"]],
  ["law", ["legal_service"]],
  ["realestate", ["real_estate_service", "real_estate_investment"]],
  ["construction", ["building_or_construction_service", "contractor"]],
  ["b2b", ["accountant", "b2b_service", "business_management_service", "business_consulting", "advertising_or_marketing_service", "marketing_agency"]],
  ["hotel", ["lodging"]],
  ["dealer", ["car_dealer", "automotive_dealer", "motor_vehicle_dealer"]],
  ["restaurant", ["restaurant"]],
  ["beauty", ["personal_or_beauty_service", "spa", "wellness_service"]],
  ["retail", ["hardware_home_and_garden_store", "furniture_store", "hardware_store"]],
];

/** First CRM sector whose tokens appear in the place's taxonomy hierarchy. */
export function sectorFor(hierarchy: string[] | null | undefined, wanted?: string[]): string | null {
  const h = new Set(hierarchy ?? []);
  for (const [key, tokens] of SECTOR_TOKENS) {
    if (wanted && !wanted.includes(key)) continue;
    if (tokens.some((t) => h.has(t))) return key;
  }
  return null;
}

/** SQL CASE that assigns the same sector as `sectorFor`, so DuckDB filters before download. */
export function sectorSqlCase(wanted: string[]): string {
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const rules = SECTOR_TOKENS.filter(([k]) => wanted.includes(k)).map(([k, t]) => `WHEN list_has_any(taxonomy.hierarchy, [${t.map(q).join(", ")}]) THEN ${q(k)}`);
  return rules.length ? `CASE ${rules.join(" ")} ELSE NULL END` : "NULL";
}

export const OverturePlace = z.object({
  id: z.string().max(80),
  name: z.string().min(1).max(200),
  sectorKey: z.string().max(40),
  category: z.string().max(120),
  confidence: z.number().min(0).max(1),
  website: z.string().max(500).nullable(),
  phone: z.string().max(60).nullable(),
  email: z.string().max(200).nullable(),
  facebook: z.string().max(500).nullable(),
  instagram: z.string().max(500).nullable(),
  linkedin: z.string().max(500).nullable(),
  address: z.string().max(300).nullable(),
  city: z.string().max(120).nullable(),
  region: z.string().max(120).nullable(),
  countryCode: z.string().max(3).nullable(),
  lat: z.number(),
  lon: z.number(),
  datasets: z.array(z.string().max(40)).max(20),
});
export type OverturePlace = z.infer<typeof OverturePlace>;

export const OvertureFile = z.object({
  source: z.literal("overture"),
  batchId: z.string().max(80),
  release: z.string().max(40),
  area: z.string().max(200),
  generatedAt: z.string().max(40),
  places: z.array(OverturePlace).max(20_000),
});
export type OvertureFile = z.infer<typeof OvertureFile>;

type Row = {
  id: string;
  name: string | null;
  sector: string | null;
  category: string | null;
  confidence: number | null;
  websites: string[] | null;
  phones: string[] | null;
  emails: string[] | null;
  socials: string[] | null;
  freeform: string | null;
  locality: string | null;
  postcode: string | null;
  region: string | null;
  country: string | null;
  lat: number;
  lon: number;
  datasets: string[] | null;
};

const first = (xs: string[] | null | undefined, re?: RegExp) => (xs ?? []).find((x) => x && (!re || re.test(x))) ?? null;
/** Drops tracking parameters (utm_*, gclid…) that listings append to websites. */
export function cleanUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|gclid|fbclid|y_source|mc_)/i.test(k)) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return null;
  }
}
const social = (xs: string[] | null | undefined, host: RegExp) => first(xs, host);

/** DuckDB row → place for the export file. */
export function mapOvertureRow(r: Row): OverturePlace | null {
  if (!r.name || !r.sector) return null;
  const address = [r.freeform, r.postcode, r.locality].filter(Boolean).join(", ");
  return {
    id: r.id,
    name: r.name.trim().slice(0, 200),
    sectorKey: r.sector,
    category: (r.category ?? r.sector).slice(0, 120),
    confidence: Math.round((r.confidence ?? 0) * 1000) / 1000,
    website: cleanUrl(first(r.websites, /^https?:\/\//i)),
    phone: first(r.phones),
    email: first(r.emails, /@/)?.toLowerCase() ?? null,
    facebook: social(r.socials, /facebook\.com/i),
    instagram: social(r.socials, /instagram\.com/i),
    linkedin: social(r.socials, /linkedin\.com/i),
    address: address || null,
    city: r.locality,
    region: r.region,
    countryCode: r.country?.toUpperCase() ?? null,
    lat: Number(r.lat),
    lon: Number(r.lon),
    datasets: [...new Set((r.datasets ?? []).filter((d) => d && d !== "Overture"))],
  };
}

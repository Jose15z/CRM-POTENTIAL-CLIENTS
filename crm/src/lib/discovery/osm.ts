/**
 * Free business discovery from OpenStreetMap (ODbL — attribution shown in the UI).
 * Nominatim: ≤1 request/s, identifying User-Agent, results cached.
 * Overpass: one query per search, modest timeouts.
 * Same source Sellbird uses by default, available here even when Sellbird is offline.
 */
import { SECTOR_BY_KEY } from "@/lib/scoring/sectors";

const UA = process.env.OSM_USER_AGENT || "ProspectCRM/1.0 (self-hosted business directory research)";
const OVERPASS = process.env.OVERPASS_URL
  ? [process.env.OVERPASS_URL]
  : ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
const NOMINATIM = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";

export type DiscoveredBusiness = {
  osmId: string;
  name: string;
  sectorKey: string;
  category: string;
  website: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  countryCode: string | null;
  lat: number;
  lon: number;
  sourceUrl: string;
};

const geoCache = new Map<string, { bbox: [number, number, number, number]; country: string; countryCode: string; display: string }>();
let lastNominatim = 0;

export async function geocodeCity(query: string) {
  const key = query.trim().toLowerCase();
  if (geoCache.has(key)) return geoCache.get(key)!;
  const wait = 1100 - (Date.now() - lastNominatim);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatim = Date.now();
  const res = await fetch(`${NOMINATIM}/search?format=jsonv2&limit=1&addressdetails=1&q=${encodeURIComponent(query)}`, {
    headers: { "user-agent": UA, "accept-language": "es,en" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const [hit] = (await res.json()) as { boundingbox: string[]; display_name: string; address?: { country?: string; country_code?: string } }[];
  if (!hit) throw new Error(`No se encontró la ciudad "${query}"`);
  const [s, n, w, e] = hit.boundingbox.map(Number);
  const out = { bbox: [s, w, n, e] as [number, number, number, number], country: hit.address?.country ?? "", countryCode: (hit.address?.country_code ?? "").toUpperCase(), display: hit.display_name };
  geoCache.set(key, out);
  return out;
}

export function buildOverpassQuery(bbox: [number, number, number, number], tagFilters: string[], limit: number): string {
  const b = bbox.join(",");
  const parts = tagFilters.flatMap((f) => {
    const [k, v] = f.split("=");
    return [`nwr["${k}"="${v}"]["name"](${b});`];
  });
  return `[out:json][timeout:25];(${parts.join("")});out center tags ${Math.min(limit, 500)};`;
}

type OsmEl = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

export function mapElement(el: OsmEl, sectorKey: string, geo: { country: string; countryCode: string }, cityName: string): DiscoveredBusiness | null {
  const t = el.tags ?? {};
  if (!t.name) return null;
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (lat == null || lon == null) return null;
  const website = t.website || t["contact:website"] || t.url || null;
  const addr = [t["addr:street"] && `${t["addr:street"]} ${t["addr:housenumber"] ?? ""}`.trim(), t["addr:postcode"], t["addr:city"]].filter(Boolean).join(", ");
  const category = Object.entries(t).find(([k]) => ["amenity", "shop", "office", "craft", "tourism", "healthcare"].includes(k))?.join("=") ?? sectorKey;
  return {
    osmId: `${el.type}/${el.id}`,
    name: t.name,
    sectorKey,
    category,
    website,
    phone: t.phone || t["contact:phone"] || null,
    email: t.email || t["contact:email"] || null,
    address: addr || null,
    city: t["addr:city"] || cityName,
    country: geo.country,
    countryCode: geo.countryCode,
    lat,
    lon,
    sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
  };
}

export async function discoverOsm(params: { city: string; sectorKeys: string[]; limit?: number; onlyWithoutWebsite?: boolean }): Promise<{ results: DiscoveredBusiness[]; area: string }> {
  const geo = await geocodeCity(params.city);
  const filters = params.sectorKeys.flatMap((k) => SECTOR_BY_KEY.get(k)?.osm ?? []);
  if (!filters.length) throw new Error("Los sectores elegidos no tienen etiquetas OSM.");
  const limit = params.limit ?? 100;
  const query = buildOverpassQuery(geo.bbox, filters, limit * 2);
  let json: { elements: OsmEl[] } | null = null;
  const errors: string[] = [];
  for (const endpoint of OVERPASS) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "user-agent": UA, accept: "application/json, */*", "content-type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) {
        errors.push(`${new URL(endpoint).host} ${res.status}`);
        continue; // busy mirror: try the next one
      }
      json = (await res.json()) as { elements: OsmEl[] };
      break;
    } catch (e) {
      errors.push(`${new URL(endpoint).host} ${(e as Error).message}`);
    }
  }
  if (!json) throw new Error(`Overpass no disponible (${errors.join("; ")}). Inténtalo de nuevo en un minuto.`);
  const cityName = params.city.split(",")[0].trim();
  const out: DiscoveredBusiness[] = [];
  const seen = new Set<string>();
  for (const el of json.elements) {
    const tags = el.tags ?? {};
    const sectorKey =
      params.sectorKeys.find((k) => (SECTOR_BY_KEY.get(k)?.osm ?? []).some((f) => { const [a, b] = f.split("="); return tags[a] === b; })) ?? params.sectorKeys[0];
    const b = mapElement(el, sectorKey, geo, cityName);
    if (!b) continue;
    const key = b.name.toLowerCase();
    if (seen.has(key)) continue; // branches of the same name count once
    seen.add(key);
    if (params.onlyWithoutWebsite && b.website) continue;
    out.push(b);
    if (out.length >= limit) break;
  }
  return { results: out, area: geo.display };
}

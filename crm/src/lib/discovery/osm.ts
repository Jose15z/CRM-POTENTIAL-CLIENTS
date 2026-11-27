/**
 * Free business discovery from OpenStreetMap (ODbL — attribution shown in the UI).
 * Nominatim: ≤1 request/s, identifying User-Agent, results cached.
 * Overpass: one query per search, modest timeouts.
 * Same source Sellbird uses by default, available here even when Sellbird is offline.
 */
import { SECTOR_BY_KEY } from "@/lib/scoring/sectors";
import { MAJOR_CITIES, cityBox } from "./cities";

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

type Geo = { bbox: [number, number, number, number]; lat: number; lon: number; kind: string; country: string; countryCode: string; display: string };
const geoCache = new Map<string, Geo>();
let lastNominatim = 0;

export async function geocodeCity(query: string): Promise<Geo> {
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
  const [hit] = (await res.json()) as { boundingbox: string[]; lat: string; lon: string; addresstype?: string; display_name: string; address?: { country?: string; country_code?: string } }[];
  if (!hit) throw new Error(`No se encontró el lugar "${query}"`);
  const [s, n, w, e] = hit.boundingbox.map(Number);
  const out: Geo = {
    bbox: [s, w, n, e],
    lat: Number(hit.lat),
    lon: Number(hit.lon),
    kind: hit.addresstype ?? "",
    country: hit.address?.country ?? "",
    countryCode: (hit.address?.country_code ?? "").toUpperCase(),
    display: hit.display_name,
  };
  geoCache.set(key, out);
  return out;
}

export function buildOverpassQuery(bbox: [number, number, number, number], tagFilters: string[], limit: number): string {
  const b = bbox.map((x) => x.toFixed(4)).join(",");
  const byKey = new Map<string, Set<string>>();
  for (const f of tagFilters) {
    const [k, v] = f.split("=");
    if (!byKey.has(k)) byKey.set(k, new Set());
    byKey.get(k)!.add(v);
  }
  const parts = [...byKey].map(([k, vs]) => (vs.size === 1 ? `nwr["${k}"="${[...vs][0]}"]["name"](${b});` : `nwr["${k}"~"^(${[...vs].join("|")})$"]["name"](${b});`));
  return `[out:json][timeout:20];(${parts.join("")});out center tags ${Math.min(limit, 500)};`;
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

/** Areas wider than this (degrees) are too heavy for one Overpass query. */
const MAX_SPAN = 0.6;

/** Splits the search area into city-sized boxes Overpass can answer quickly. */
export function searchBoxes(geo: Geo): { label: string; bbox: [number, number, number, number] }[] {
  const [s, w, n, e] = geo.bbox;
  const wide = n - s > MAX_SPAN || e - w > MAX_SPAN;
  if (!wide) return [{ label: geo.display.split(",")[0], bbox: geo.bbox }];
  const isCountry = ["country", "state", "region", "province"].includes(geo.kind) || n - s > 3;
  const cities = isCountry ? (MAJOR_CITIES[geo.countryCode] ?? []).filter((c) => c.lat >= s && c.lat <= n && c.lon >= w && c.lon <= e) : [];
  if (cities.length) return cities.map((c) => ({ label: c.name, bbox: cityBox(c) }));
  if (isCountry) throw new Error(`"${geo.display.split(",")[0]}" es un área demasiado grande. Escribe una ciudad, por ejemplo "Berlín, Alemania".`);
  // A large metro area: search its centre.
  return [{ label: geo.display.split(",")[0], bbox: cityBox({ name: "", lat: geo.lat, lon: geo.lon }, MAX_SPAN / 2) }];
}

let preferredMirror = 0;

async function overpass(query: string, deadline: number): Promise<OsmEl[]> {
  const errors: string[] = [];
  for (let i = 0; i < OVERPASS.length; i++) {
    const idx = (preferredMirror + i) % OVERPASS.length;
    const endpoint = OVERPASS[idx];
    const left = deadline - Date.now();
    if (left < 3000) break;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "user-agent": UA, accept: "application/json, */*", "content-type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(Math.min(25_000, left)),
      });
      if (!res.ok) {
        errors.push(`${new URL(endpoint).host} ${res.status}`);
        continue; // busy mirror: try the next one
      }
      const json = (await res.json()) as { elements?: OsmEl[]; remark?: string };
      if (!json.elements?.length && json.remark?.includes("timed out")) {
        errors.push(`${new URL(endpoint).host} timeout`);
        continue;
      }
      preferredMirror = idx;
      return json.elements ?? [];
    } catch (e) {
      errors.push(`${new URL(endpoint).host} ${(e as Error).name === "TimeoutError" ? "timeout" : (e as Error).message}`);
    }
  }
  throw new Error(`Overpass no disponible (${errors.join("; ") || "sin tiempo"}). Inténtalo de nuevo en un minuto.`);
}

export async function discoverOsm(params: { city: string; sectorKeys: string[]; limit?: number; onlyWithoutWebsite?: boolean; budgetMs?: number }): Promise<{ results: DiscoveredBusiness[]; area: string }> {
  const geo = await geocodeCity(params.city);
  const filters = params.sectorKeys.flatMap((k) => SECTOR_BY_KEY.get(k)?.osm ?? []);
  if (!filters.length) throw new Error("Los sectores elegidos no tienen etiquetas OSM.");
  const limit = params.limit ?? 100;
  const boxes = searchBoxes(geo);
  const deadline = Date.now() + (params.budgetMs ?? 45_000);
  const out: DiscoveredBusiness[] = [];
  const seen = new Set<string>();
  const searched: string[] = [];
  let lastError: Error | null = null;

  for (const box of boxes) {
    if (out.length >= limit || deadline - Date.now() < 3000) break;
    // Spread results across cities: ask each one for its share, with headroom for filtering.
    const want = boxes.length > 1 ? Math.ceil((limit - out.length) / Math.max(1, Math.min(3, boxes.length - searched.length))) : limit;
    let elements: OsmEl[];
    try {
      elements = await overpass(buildOverpassQuery(box.bbox, filters, want * (params.onlyWithoutWebsite ? 4 : 2)), deadline);
    } catch (e) {
      lastError = e as Error;
      if (boxes.length === 1) throw e;
      continue;
    }
    searched.push(box.label);
    const cityName = boxes.length > 1 ? box.label : params.city.split(",")[0].trim();
    let taken = 0;
    for (const el of elements) {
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
      taken++;
      if (out.length >= limit || taken >= want) break;
    }
  }
  if (!searched.length && lastError) throw lastError;
  const area = boxes.length > 1 ? `${geo.display} · ciudades: ${searched.join(", ")}` : geo.display;
  return { results: out, area };
}

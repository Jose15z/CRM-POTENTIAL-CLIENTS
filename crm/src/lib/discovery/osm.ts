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
  : ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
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

/** Nominatim usage policy: at most one request per second. */
async function nominatim(path: string): Promise<Response> {
  const wait = 1100 - (Date.now() - lastNominatim);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatim = Date.now();
  const res = await fetch(`${NOMINATIM}${path}`, { headers: { "user-agent": UA, "accept-language": "es,en" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  return res;
}

export async function geocodeCity(query: string): Promise<Geo> {
  const key = query.trim().toLowerCase();
  if (geoCache.has(key)) return geoCache.get(key)!;
  const res = await nominatim(`/search?format=jsonv2&limit=1&addressdetails=1&q=${encodeURIComponent(query)}`);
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

/** When every mirror failed recently, skip Overpass for a while and go straight to Nominatim. */
let overpassDownUntil = 0;

/** Asks all mirrors at once and keeps the first good answer (public mirrors are often overloaded). */
async function overpass(query: string, timeoutMs: number): Promise<OsmEl[]> {
  const ctrl = new AbortController();
  const errors: string[] = [];
  const attempts = OVERPASS.map(async (endpoint) => {
    const host = new URL(endpoint).host;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "user-agent": UA, accept: "application/json, */*", "content-type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(timeoutMs)]),
      });
      if (!res.ok) throw new Error(`${res.status}`);
      const json = (await res.json()) as { elements?: OsmEl[]; remark?: string };
      if (!json.elements?.length && json.remark?.includes("timed out")) throw new Error("timeout");
      return json.elements ?? [];
    } catch (e) {
      const err = e as Error;
      errors.push(`${host} ${err.name === "TimeoutError" ? "timeout" : err.message}`);
      throw err;
    }
  });
  try {
    const elements = await Promise.any(attempts);
    ctrl.abort(); // cancel the slower mirrors
    return elements;
  } catch {
    throw new Error(`Overpass no disponible (${errors.join("; ")})`);
  }
}

type NominatimHit = {
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  name?: string;
  category: string;
  type: string;
  extratags?: Record<string, string> | null;
  address?: Record<string, string>;
};

/** Fallback: Nominatim answers "[key=value]" POI searches inside a bounded box (≤50 per tag, 1 req/s). */
async function nominatimPois(bbox: [number, number, number, number], tagFilters: string[], deadline: number): Promise<OsmEl[]> {
  const [s, w, n, e] = bbox;
  const out: OsmEl[] = [];
  let ok = 0;
  for (const f of tagFilters) {
    if (deadline - Date.now() < 2500) break;
    try {
      const res = await nominatim(`/search?format=jsonv2&q=${encodeURIComponent(`[${f}]`)}&viewbox=${w},${n},${e},${s}&bounded=1&extratags=1&addressdetails=1&limit=50`);
      const hits = (await res.json()) as NominatimHit[];
      ok++;
      for (const h of hits) {
        if (!h.name) continue;
        const a = h.address ?? {};
        const tags: Record<string, string> = { ...(h.extratags ?? {}), name: h.name, [h.category]: h.type };
        if (a.road) tags["addr:street"] = a.road;
        if (a.house_number) tags["addr:housenumber"] = a.house_number;
        if (a.postcode) tags["addr:postcode"] = a.postcode;
        const city = a.city || a.town || a.village;
        if (city) tags["addr:city"] = city;
        out.push({ type: h.osm_type, id: h.osm_id, lat: Number(h.lat), lon: Number(h.lon), tags });
      }
    } catch {
      /* one tag failing should not lose the others */
    }
  }
  if (!ok) throw new Error("OpenStreetMap no responde (Overpass y Nominatim). Inténtalo de nuevo en unos minutos.");
  return out;
}

/** Overpass first (complete data); Nominatim when every Overpass mirror is down. */
async function fetchElements(bbox: [number, number, number, number], filters: string[], limit: number, deadline: number): Promise<{ elements: OsmEl[]; via: "overpass" | "nominatim" }> {
  if (Date.now() > overpassDownUntil) {
    try {
      return { elements: await overpass(buildOverpassQuery(bbox, filters, limit), Math.min(15_000, deadline - Date.now() - 2000)), via: "overpass" };
    } catch {
      overpassDownUntil = Date.now() + 120_000;
    }
  }
  return { elements: await nominatimPois(bbox, filters, deadline), via: "nominatim" };
}

/** Round-robin across the chosen sectors so one busy sector cannot fill the whole result list. */
export function interleaveBySector(elements: OsmEl[], sectorKeys: string[]): { el: OsmEl; sectorKey: string }[] {
  const buckets = new Map<string, OsmEl[]>(sectorKeys.map((k) => [k, []]));
  for (const el of elements) {
    const tags = el.tags ?? {};
    const key = sectorKeys.find((k) => (SECTOR_BY_KEY.get(k)?.osm ?? []).some((f) => { const [a, b] = f.split("="); return tags[a] === b; })) ?? sectorKeys[0];
    buckets.get(key)!.push(el);
  }
  const lists = [...buckets].filter(([, l]) => l.length);
  const out: { el: OsmEl; sectorKey: string }[] = [];
  for (let i = 0; lists.some(([, l]) => i < l.length); i++) for (const [k, l] of lists) if (i < l.length) out.push({ el: l[i], sectorKey: k });
  return out;
}

export type DiscoveryFilters = {
  /** "none": only businesses without a website in OSM (best leads); "with": only with one (redesign leads). */
  web?: "all" | "none" | "with";
  requirePhone?: boolean;
  requireEmail?: boolean;
  /** Skip franchises/chains (OSM brand tags): they rarely buy their own website. */
  excludeChains?: boolean;
  /** Name must contain this text (accent- and case-insensitive). */
  keyword?: string;
  /** Search only this many km around the city centre (single-city searches). */
  radiusKm?: number;
};

const fold = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function passesFilters(b: DiscoveredBusiness, tags: Record<string, string>, f: DiscoveryFilters): boolean {
  if (f.web === "none" && b.website) return false;
  if (f.web === "with" && !b.website) return false;
  if (f.requirePhone && !b.phone) return false;
  if (f.requireEmail && !b.email) return false;
  if (f.excludeChains && (tags.brand || tags["brand:wikidata"] || tags["brand:wikipedia"])) return false;
  if (f.keyword?.trim() && !fold(b.name).includes(fold(f.keyword.trim()))) return false;
  return true;
}

export async function discoverOsm(params: { city: string; sectorKeys: string[]; limit?: number; onlyWithoutWebsite?: boolean; budgetMs?: number } & DiscoveryFilters): Promise<{ results: DiscoveredBusiness[]; area: string }> {
  const geo = await geocodeCity(params.city);
  const filters = params.sectorKeys.flatMap((k) => SECTOR_BY_KEY.get(k)?.osm ?? []);
  if (!filters.length) throw new Error("Los sectores elegidos no tienen etiquetas OSM.");
  const limit = params.limit ?? 100;
  const f: DiscoveryFilters = { ...params, web: params.web ?? (params.onlyWithoutWebsite ? "none" : "all") };
  let boxes = searchBoxes(geo);
  if (f.radiusKm && boxes.length === 1) boxes = [{ label: boxes[0].label, bbox: cityBox({ name: "", lat: geo.lat, lon: geo.lon }, Math.min(f.radiusKm, 40) / 111) }];
  // Strict filters discard most raw results, so ask OSM for more.
  const strict = (f.web !== "all" ? 1 : 0) + (f.requirePhone ? 1 : 0) + (f.requireEmail ? 2 : 0) + (f.keyword?.trim() ? 2 : 0) + (f.excludeChains ? 0.5 : 0);
  const headroom = Math.min(8, 2 + strict * 1.5);
  const deadline = Date.now() + (params.budgetMs ?? 45_000);
  const out: DiscoveredBusiness[] = [];
  const seen = new Set<string>();
  const searched: string[] = [];
  let lastError: Error | null = null;
  let usedFallback = false;

  for (const box of boxes) {
    if (out.length >= limit || deadline - Date.now() < 3000) break;
    // Spread results across cities: ask each one for its share, with headroom for filtering.
    const want = boxes.length > 1 ? Math.ceil((limit - out.length) / Math.max(1, Math.min(3, boxes.length - searched.length))) : limit;
    let elements: OsmEl[];
    try {
      const r = await fetchElements(box.bbox, filters, Math.ceil(want * headroom), deadline);
      elements = r.elements;
      if (r.via === "nominatim") usedFallback = true;
    } catch (e) {
      lastError = e as Error;
      if (boxes.length === 1) throw e;
      continue;
    }
    searched.push(box.label);
    const cityName = boxes.length > 1 ? box.label : params.city.split(",")[0].trim();
    let taken = 0;
    for (const { el, sectorKey } of interleaveBySector(elements, params.sectorKeys)) {
      const b = mapElement(el, sectorKey, geo, cityName);
      if (!b) continue;
      const key = b.name.toLowerCase();
      if (seen.has(key)) continue; // branches of the same name count once
      seen.add(key);
      if (!passesFilters(b, el.tags ?? {}, f)) continue;
      out.push(b);
      taken++;
      if (out.length >= limit || taken >= want) break;
    }
  }
  if (!searched.length && lastError) throw lastError;
  let area = boxes.length > 1 ? `${geo.display} · ciudades: ${searched.join(", ")}` : geo.display;
  if (usedFallback) area += " · vía Nominatim (Overpass saturado; resultados parciales)";
  return { results: out, area };
}

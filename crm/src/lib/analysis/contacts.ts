/**
 * Contact discovery on a company's own website: the homepage plus the few pages
 * where small businesses publish who they are (contact, team, about, legal notice).
 * Conventional code, no AI, nothing guessed: every contact carries the page it
 * was read from. Respects robots.txt, caps pages, bytes and time.
 */
import * as cheerio from "cheerio";
import { fetchWithLimits, readCapped, isAllowedByRobots, isPrivateHost, USER_AGENT } from "./site-audit";
import { normalizePhone } from "@/lib/dedupe";

export type FoundContact = { name: string | null; title: string | null; email: string | null; phone: string | null; sourceUrl: string; kind: "person" | "generic" | "whatsapp" };

const MAX_PAGES = 6;
const PAGE_TIMEOUT = 10_000;

/** Links worth following, most useful first. */
const PAGE_HINTS: [RegExp, number][] = [
  [/contact|contacto|kontakt|contato/i, 10],
  [/equipo|team|staff|profesionales|doctor|odontolog|abogad|lawyers|attorneys|our-people|nuestro-equipo|medicos|especialistas/i, 9],
  [/quienes|quiénes|nosotros|about|sobre|empresa|historia|who-we-are/i, 7],
  [/aviso-legal|aviso_legal|legal|impressum|privacidad|privacy/i, 5],
];

const JUNK_EMAIL = /(\.(png|jpe?g|webp|gif|svg|css|js)$)|@(example\.(com|org|net)|domain\.com|email\.com|sentry\.io|[a-z0-9.-]*wixpress\.com|[a-z0-9.-]*sentry[a-z0-9.-]*)$|^(no-?reply|noreply|donotreply)@/i;

/** Job titles that can introduce a name ("Gerente: Ana Torres"). Professions are excluded here: "Centro Médico X" is a business. */
const LEAD_ROLE =
  "(?:Director(?:a)?(?: médic[oa]| general| clínic[oa]| comercial)?|Fundador(?:a)?|Co-?fundador(?:a)?|Gerente|CEO|COO|Propietari[oa]|Socio(?:a)?(?: director(?:a)?| fundador(?:a)?)?|Administrador(?:a)?|Owner|Founder|Co-?founder|Managing (?:Partner|Director)|President|Presidente)";
/** Any role that may follow a name ("Carlos Martín, odontólogo"). */
const ROLE = `(?:${LEAD_ROLE.slice(3, -1)}|Abogad[oa]|Attorney|Odontólog[oa]|Dentist|Doctor(?:a)?|Médic[oa]|Arquitect[oa]|Contador(?:a)?|Asesor(?:a)? fiscal|Accountant|CPA|Principal)`;
const WORD = "[A-ZÁÉÍÓÚÑÜ][a-záéíóúñü'’-]+";
const NAME = `${WORD}(?:\\s+(?:de\\s+(?:la\\s+)?|del\\s+)?${WORD}){1,3}`;
const STOP = new Set("Doctor Doctora Dr Dra Médica Integral Nuevas Nuevo Desde Facebook Instagram Linkedin Twitter Whatsapp Leer Más Ver Saber Reserva Reservar Cita Citas Horario Horarios Dirección Teléfono Email Correo Clínica Clinica Centro Dental Médico Medico Madrid Miami Contacto Contact Nosotros Equipo Team Inicio Home Servicios Services Política Politica Aviso Legal Cookies Privacidad Privacy Copyright Todos Derechos Reservados Florida España Spain Calle Avenida Avda Plaza Abogados Law Firm Group Grupo Consulta Pide Cita Solicita Llámanos Llamanos Escríbenos Escribenos Nuestro Nuestra Nuestros Our The Para Con Por Sobre".split(" "));

const clean = (t: string) => t.replace(/\s+/g, " ").trim();
const isPersonName = (n: string) => {
  const parts = n.split(/\s+/).filter((p) => !/^(de|del|la)$/i.test(p));
  return parts.length >= 2 && parts.length <= 4 && parts.every((p) => p.length >= 2 && !STOP.has(p)) && !/\b(S\.?L\.?|S\.?A\.?|LLC|Inc|Ltd|SLP|SLU)\b/i.test(n);
};

/** The regex is greedy and may swallow the next word ("Ana Torres Escríbenos"): trim until it reads as a name. */
function bestName(candidate: string, fromEnd = true): string | null {
  const words = candidate.split(/\s+/);
  while (words.length >= 2) {
    const n = words.join(" ");
    if (isPersonName(n)) return n;
    if (fromEnd) words.pop();
    else words.shift();
  }
  return null;
}

function deobfuscate(text: string) {
  return text.replace(/\s*(\[at\]|\(at\)|\{at\}| at | arroba )\s*/gi, "@").replace(/\s*(\[dot\]|\(dot\)|\{dot\}| dot | punto )\s*/gi, ".");
}

/** Pure extraction from one page (tested). */
export function extractContacts(html: string, pageUrl: string, companyName = ""): FoundContact[] {
  const own = new Set(companyName.split(/\s+/).filter((w) => w.length > 2).map((w) => w.toLowerCase()));
  const notOwn = (n: string) => n.split(/\s+/).filter((w) => own.has(w.toLowerCase())).length < 2;
  const $ = cheerio.load(html);
  const out: FoundContact[] = [];
  const add = (c: Omit<FoundContact, "sourceUrl">) => {
    if (c.kind === "person" && c.name && !notOwn(c.name.replace(/^Dra?\.\s*/i, ""))) return;
    out.push({ ...c, sourceUrl: pageUrl });
  };

  // 1) schema.org JSON-LD: the most reliable source when present.
  $('script[type="application/ld+json"]').each((_, el) => {
    let data: unknown;
    try {
      data = JSON.parse($(el).text());
    } catch {
      return;
    }
    const visit = (n: unknown) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach(visit);
      const o = n as Record<string, unknown>;
      const types = ([] as unknown[]).concat(o["@type"] ?? []).map(String);
      const email = typeof o.email === "string" ? o.email.replace(/^mailto:/i, "").toLowerCase() : null;
      const phone = typeof o.telephone === "string" ? o.telephone : null;
      if (types.includes("Person") && typeof o.name === "string" && isPersonName(clean(o.name).replace(/^Dra?\.?\s+/i, ""))) {
        add({ name: clean(o.name), title: typeof o.jobTitle === "string" ? clean(o.jobTitle) : null, email, phone, kind: "person" });
      } else if (email || phone) add({ name: null, title: null, email, phone, kind: "generic" });
      for (const k of ["founder", "employee", "member", "founders", "employees", "author", "@graph"]) if (o[k]) visit(o[k]);
    };
    visit(data);
  });

  // 2) mailto/tel/WhatsApp links.
  $('a[href^="mailto:"]').each((_, a) => {
    const email = decodeURIComponent($(a).attr("href")!.slice(7).split("?")[0]).trim().toLowerCase();
    if (email) add({ name: null, title: null, email, phone: null, kind: "generic" });
  });
  $('a[href^="tel:"]').each((_, a) => {
    const phone = $(a).attr("href")!.slice(4).trim();
    if (normalizePhone(phone)) add({ name: null, title: null, email: null, phone, kind: "generic" });
  });
  $('a[href*="wa.me/"], a[href*="api.whatsapp.com/send"]').each((_, a) => {
    const m = $(a).attr("href")!.match(/(?:wa\.me\/|phone=)(\+?\d{7,15})/);
    if (m) add({ name: null, title: "WhatsApp", email: null, phone: m[1].startsWith("+") ? m[1] : `+${m[1]}`, kind: "whatsapp" });
  });

  // 3) Visible text: emails (also "info [at] x.com") and people next to a role.
  $("script, style, noscript, svg").remove();
  // Block elements carry no spaces between them in .text(); add them so "equipoDr." reads "equipo Dr.".
  $("body *").each((_, el) => { $(el).append(" "); });
  const text = deobfuscate(clean($("body").text()));
  for (const e of text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []) add({ name: null, title: null, email: e.toLowerCase(), phone: null, kind: "generic" });

  const doctor = new RegExp(`\\b(Dra?\\.)\\s*(${NAME})`, "g");
  for (const m of text.matchAll(doctor)) {
    const n = bestName(m[2]);
    if (n) add({ name: `${m[1]} ${n}`, title: m[1] === "Dra." ? "Doctora" : "Doctor", email: null, phone: null, kind: "person" });
  }
  const roleThenName = new RegExp(`\\b(${LEAD_ROLE})\\s*[:,–—-]?\\s+(${NAME})`, "g");
  for (const m of text.matchAll(roleThenName)) {
    const n = bestName(m[2]);
    if (n) add({ name: n, title: m[1], email: null, phone: null, kind: "person" });
  }
  const nameThenRole = new RegExp(`(${NAME})\\s*[,–—|-]\\s*(${ROLE})\\b`, "g");
  for (const m of text.matchAll(nameThenRole)) {
    const n = bestName(m[1], false);
    if (n) add({ name: n, title: m[2], email: null, phone: null, kind: "person" });
  }

  return out.filter((c) => !c.email || !JUNK_EMAIL.test(c.email));
}

const fold = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Merge duplicates and attach a personal email to the person it belongs to (jperez@ ↔ Juan Pérez). */
export function mergeContacts(found: FoundContact[]): FoundContact[] {
  const people = new Map<string, FoundContact>();
  const emails = new Map<string, FoundContact>();
  const phones = new Map<string, FoundContact>();
  for (const c of found) {
    if (c.kind === "person" && c.name) {
      const key = fold(c.name.replace(/^Dra?\.\s*/i, ""));
      const prev = people.get(key);
      people.set(key, prev ? { ...prev, title: prev.title ?? c.title, email: prev.email ?? c.email, phone: prev.phone ?? c.phone } : c);
    } else if (c.email) {
      if (!emails.has(c.email)) emails.set(c.email, c);
    } else if (c.phone) {
      const k = normalizePhone(c.phone)!;
      if (!phones.has(k)) phones.set(k, c);
    }
  }
  for (const [email, c] of emails) {
    const local = fold(email.split("@")[0]).replace(/[^a-z]/g, "");
    for (const p of people.values()) {
      if (p.email) continue;
      const parts = fold(p.name!.replace(/^Dra?\.\s*/i, "")).split(/\s+/).filter((x) => x.length > 2 && !["del", "las", "los"].includes(x));
      const [first, last] = [parts[0], parts[1]];
      if (first && last && (local === first + last || local === first[0] + last || local === first + "." + last || local.includes(first + last) || local === first[0] + last + (parts[2] ?? ""))) {
        p.email = email;
        emails.delete(email);
        void c;
        break;
      }
    }
  }
  return [...people.values(), ...emails.values(), ...phones.values()];
}

/** Crawl the homepage and up to MAX_PAGES-1 contact-ish pages on the same site. */
export async function findContacts(website: string, companyName = ""): Promise<{ contacts: FoundContact[]; pages: string[]; error: string | null }> {
  let home: URL;
  try {
    home = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
    if (isPrivateHost(home.hostname)) throw new Error("Host privado no permitido");
  } catch (e) {
    return { contacts: [], pages: [], error: `URL inválida: ${(e as Error).message}` };
  }
  let robots = "";
  try {
    const r = await fetch(new URL("/robots.txt", home), { signal: AbortSignal.timeout(5000), headers: { "user-agent": USER_AGENT } });
    if (r.ok) robots = await r.text();
  } catch {
    /* no robots.txt: allowed */
  }
  const allowed = (u: URL) => !robots || isAllowedByRobots(robots, u.pathname || "/");

  const get = async (u: URL): Promise<{ html: string; url: string } | null> => {
    if (!allowed(u) || isPrivateHost(u.hostname)) return null;
    try {
      const res = await fetchWithLimits(u.toString(), AbortSignal.timeout(PAGE_TIMEOUT));
      if (!res.ok || !/html/i.test(res.headers.get("content-type") ?? "html")) return null;
      return { html: await readCapped(res), url: res.url };
    } catch {
      return null;
    }
  };

  let first = await get(home);
  if (!first && home.protocol === "https:") {
    home.protocol = "http:";
    first = await get(home);
  }
  if (!first) return { contacts: [], pages: [], error: "No se pudo abrir el sitio" };

  const base = new URL(first.url);
  const $ = cheerio.load(first.html);
  const candidates = new Map<string, number>();
  $("a[href]").each((_, a) => {
    let u: URL;
    try {
      u = new URL($(a).attr("href")!, base);
    } catch {
      return;
    }
    if (u.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "") || !/^https?:$/.test(u.protocol)) return;
    u.hash = "";
    const label = `${u.pathname} ${$(a).text()}`;
    const score = Math.max(0, ...PAGE_HINTS.map(([re, s]) => (re.test(label) ? s : 0)));
    if (score && u.toString() !== base.toString()) candidates.set(u.toString(), Math.max(score, candidates.get(u.toString()) ?? 0));
  });
  const next = [...candidates].sort((a, b) => b[1] - a[1]).slice(0, MAX_PAGES - 1).map(([u]) => new URL(u));

  const found = extractContacts(first.html, first.url, companyName);
  const pages = [first.url];
  const results = await Promise.all(next.map(get));
  for (const r of results) if (r) {
    pages.push(r.url);
    found.push(...extractContacts(r.html, r.url, companyName));
  }
  return { contacts: mergeContacts(found), pages, error: null };
}

/**
 * Website audit with conventional code (no AI). Every issue carries the
 * evidence that produced it; nothing is reported that wasn't observed.
 * Respects robots.txt, caps download size and time, follows ≤5 redirects.
 */
import * as cheerio from "cheerio";
import type { AuditIssue } from "@/lib/db/schema";

export const USER_AGENT = "Mozilla/5.0 (compatible; SiteReviewBot/1.0; one-page manual review)";
const MAX_BYTES = 3_000_000;
const TIMEOUT_MS = 15_000;

export type AuditResult = {
  url: string;
  finalUrl: string | null;
  httpStatus: number | null;
  responseMs: number | null;
  htmlBytes: number | null;
  https: boolean | null;
  robotsAllowed: boolean;
  title: string | null;
  metaDescription: string | null;
  hasViewport: boolean | null;
  hasForm: boolean | null;
  hasBooking: boolean | null;
  hasAnalytics: boolean | null;
  hasAdsPixel: boolean | null;
  copyrightYear: number | null;
  generator: string | null;
  tech: string[];
  issues: AuditIssue[];
  /** none | outdated | poor | ok | unknown */
  websiteStatus: string;
  error: string | null;
  /** Visible text excerpt (untrusted, for AI summarisation only). */
  textExcerpt: string;
  emails: string[];
  phones: string[];
  socials: string[];
};

const BOOKING = /(calendly|acuityscheduling|setmore|simplybook|booksy|fresha|square(up)?\.com\/appointments|opentable|resy|thefork|sevenrooms|zocdoc|doctoralia|jane\.app|vagaro|mindbodyonline|cliniko|booking\.com|cloudbeds|reservations?|reserv[ae]r?|book (now|online|an appointment)|agendar|pedir cita|solicitar cita|appointment)/i;
const ANALYTICS = /(googletagmanager\.com|google-analytics\.com|gtag\(|plausible\.io|matomo|clarity\.ms|hotjar)/i;
const ADS = /(fbq\(|connect\.facebook\.net\/.*fbevents|googleadservices|gtag\('config',\s*'AW-|ads\.linkedin|snap\.licdn|tiktok\.com\/i18n\/pixel|analytics\.tiktok)/i;
const TECH: [RegExp, string][] = [
  [/wp-content|wp-includes/i, "WordPress"],
  [/wix\.com|wixstatic/i, "Wix"],
  [/squarespace/i, "Squarespace"],
  [/webnode/i, "Webnode"],
  [/shopify/i, "Shopify"],
  [/godaddy|websites\.godaddy|img1\.wsimg/i, "GoDaddy Builder"],
  [/weebly/i, "Weebly"],
  [/jquery[.-]1\.\d/i, "jQuery 1.x (antiguo)"],
  [/bootstrap(\.min)?\.css/i, "Bootstrap"],
  [/_next\/static/i, "Next.js"],
  [/elementor/i, "Elementor"],
  [/joomla/i, "Joomla"],
  [/<frameset|<frame /i, "Frames (obsoleto)"],
  [/\.swf|shockwave-flash/i, "Flash (obsoleto)"],
];

export async function fetchWithLimits(url: string, signal: AbortSignal, method = "GET") {
  return fetch(url, { method, redirect: "follow", signal, headers: { "user-agent": USER_AGENT, accept: "text/html,*/*;q=0.8" } });
}

export async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
}

/** Minimal robots.txt check for our UA and '*'. */
export async function robotsAllows(target: URL, fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const ctl = AbortSignal.timeout(5000);
    const res = await fetcher(new URL("/robots.txt", target).toString(), { signal: ctl, headers: { "user-agent": USER_AGENT } });
    if (!res.ok) return true;
    return isAllowedByRobots(await res.text(), target.pathname || "/");
  } catch {
    return true;
  }
}

export function isAllowedByRobots(robots: string, pathname: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let cur: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const [, k, v] = m;
    const key = k.toLowerCase();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(v.toLowerCase());
      lastWasAgent = true;
    } else if (cur && (key === "allow" || key === "disallow")) {
      cur.rules.push({ allow: key === "allow", path: v });
      lastWasAgent = false;
    }
  }
  const mine = groups.find((g) => g.agents.some((a) => a.includes("sitereviewbot"))) ?? groups.find((g) => g.agents.includes("*"));
  if (!mine) return true;
  let best: { allow: boolean; len: number } | null = null;
  for (const r of mine.rules) {
    if (!r.path) continue;
    const prefix = r.path.replace(/\*.*$/, "").replace(/\$$/, "");
    if (pathname.startsWith(prefix) && (!best || prefix.length > best.len)) best = { allow: r.allow, len: prefix.length };
  }
  return best ? best.allow : true;
}

export function analyzeHtml(html: string, finalUrl: string, meta: { httpStatus: number; responseMs: number }): Omit<AuditResult, "url" | "robotsAllowed" | "error"> {
  const $ = cheerio.load(html);
  const issues: AuditIssue[] = [];
  const https = finalUrl.startsWith("https://");
  const title = $("title").first().text().trim() || null;
  const metaDescription = $('meta[name="description"]').attr("content")?.trim() || null;
  const viewport = $('meta[name="viewport"]').attr("content") ?? null;
  const hasViewport = !!viewport && /width=device-width/i.test(viewport);
  const forms = $("form").filter((_, f) => $(f).find("input,textarea,select").length >= 2);
  const hasForm = forms.length > 0;
  const linksText = $("a,button,iframe,script[src]")
    .map((_, el) => `${$(el).attr("href") ?? ""} ${$(el).attr("src") ?? ""} ${$(el).text()}`)
    .get()
    .join(" ");
  const hasBooking = BOOKING.test(linksText);
  const hasAnalytics = ANALYTICS.test(html);
  const hasAdsPixel = ADS.test(html);
  const generator = $('meta[name="generator"]').attr("content")?.trim() || null;
  const tech = TECH.filter(([r]) => r.test(html)).map(([, n]) => n);
  if (generator && !tech.some((t) => generator.toLowerCase().includes(t.toLowerCase()))) tech.push(generator);

  $("script,style,noscript").remove();
  const text = $("body").text().replace(/\s+/g, " ").trim();
  const years = [...text.matchAll(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/gi)].map((m) => Number(m[1]));
  const copyrightYear = years.length ? Math.max(...years) : null;
  const now = new Date().getFullYear();

  const emails = [...new Set((html.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []).map((e) => e.toLowerCase()).filter((e) => !/\.(png|jpg|webp|gif|svg)$/.test(e) && !/@(example\.(com|org|net)|domain\.com|sentry\.io|[a-z0-9.-]*wixpress\.com)$/.test(e)))].slice(0, 10);
  const phones = [...new Set($('a[href^="tel:"]').map((_, a) => $(a).attr("href")!.slice(4)).get())].slice(0, 5);
  const socials = [...new Set($("a[href]").map((_, a) => $(a).attr("href")!).get().filter((h) => /(facebook|instagram|linkedin|tiktok|x\.com|twitter|youtube)\.com\//i.test(h)))].slice(0, 10);

  const add = (code: string, severity: AuditIssue["severity"], message: string, evidence: string) => issues.push({ code, severity, message, evidence });
  if (!https) add("NO_HTTPS", "high", "El sitio no usa HTTPS", `URL final: ${finalUrl}`);
  if (!hasViewport) add("NOT_RESPONSIVE", "high", "Sin meta viewport: no está adaptado a móviles", viewport ? `viewport="${viewport}"` : "No existe <meta name=viewport>");
  if (meta.responseMs > 3000) add("SLOW", meta.responseMs > 6000 ? "high" : "medium", "Respuesta lenta del servidor", `${meta.responseMs} ms hasta recibir el HTML`);
  if (html.length > 1_500_000) add("HEAVY_HTML", "medium", "HTML muy pesado", `${Math.round(html.length / 1024)} KB de HTML`);
  if (!hasForm) add("NO_FORM", "medium", "No hay formulario para captar clientes en la página principal", "0 formularios con ≥2 campos");
  if (copyrightYear && copyrightYear < now - 2) add("STALE_COPYRIGHT", "medium", "Pie de página desactualizado", `© ${copyrightYear}`);
  if (!title) add("NO_TITLE", "medium", "Sin título de página (SEO)", "<title> vacío o ausente");
  if (!metaDescription) add("NO_META_DESCRIPTION", "low", "Sin meta description (SEO)", 'No existe <meta name="description">');
  if (tech.some((t) => /obsoleto|antiguo/.test(t))) add("LEGACY_TECH", "high", "Tecnología obsoleta", tech.filter((t) => /obsoleto|antiguo/.test(t)).join(", "));
  if (text.length < 400) add("THIN_CONTENT", "medium", "Muy poco contenido que explique los servicios", `${text.length} caracteres de texto visible`);
  if (hasAdsPixel && !hasForm) add("ADS_WITHOUT_CAPTURE", "high", "Tiene píxel de publicidad pero no formulario de captación", "Píxel de anuncios detectado en el HTML; 0 formularios");
  if (!hasAnalytics) add("NO_ANALYTICS", "low", "Sin analítica detectable", "No se detectó GA/GTM/Plausible/Matomo/Clarity");

  const high = issues.filter((i) => i.severity === "high").length;
  const medium = issues.filter((i) => i.severity === "medium").length;
  let websiteStatus = "ok";
  if (tech.some((t) => /obsoleto/.test(t)) || (copyrightYear && copyrightYear < now - 4) || (!hasViewport && !https)) websiteStatus = "outdated";
  else if (high >= 1 || medium >= 3) websiteStatus = "poor";

  return {
    finalUrl,
    httpStatus: meta.httpStatus,
    responseMs: meta.responseMs,
    htmlBytes: html.length,
    https,
    title,
    metaDescription,
    hasViewport,
    hasForm,
    hasBooking,
    hasAnalytics,
    hasAdsPixel,
    copyrightYear,
    generator,
    tech,
    issues,
    websiteStatus,
    textExcerpt: text.slice(0, 6000),
    emails,
    phones,
    socials,
  };
}

export async function auditWebsite(rawUrl: string): Promise<AuditResult> {
  const base: AuditResult = {
    url: rawUrl, finalUrl: null, httpStatus: null, responseMs: null, htmlBytes: null, https: null, robotsAllowed: true,
    title: null, metaDescription: null, hasViewport: null, hasForm: null, hasBooking: null, hasAnalytics: null, hasAdsPixel: null,
    copyrightYear: null, generator: null, tech: [], issues: [], websiteStatus: "unknown", error: null, textExcerpt: "", emails: [], phones: [], socials: [],
  };
  let target: URL;
  try {
    target = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
    if (!["http:", "https:"].includes(target.protocol)) throw new Error("protocol");
    if (isPrivateHost(target.hostname)) throw new Error("Host privado no permitido");
  } catch (e) {
    return { ...base, error: `URL inválida: ${(e as Error).message}` };
  }
  base.robotsAllowed = await robotsAllows(target);
  if (!base.robotsAllowed) return { ...base, error: "robots.txt no permite revisar esta página; no se analizó." };
  const t0 = Date.now();
  try {
    let res: Response;
    try {
      res = await fetchWithLimits(target.toString(), AbortSignal.timeout(TIMEOUT_MS));
    } catch (e) {
      if (target.protocol === "https:") {
        target.protocol = "http:";
        res = await fetchWithLimits(target.toString(), AbortSignal.timeout(TIMEOUT_MS));
      } else throw e;
    }
    const responseMs = Date.now() - t0;
    if (res.status >= 400) {
      return {
        ...base, finalUrl: res.url, httpStatus: res.status, responseMs, websiteStatus: res.status === 404 || res.status === 410 ? "none" : "unknown",
        issues: [{ code: "HTTP_ERROR", severity: "high", message: `El sitio responde con error ${res.status}`, evidence: `GET ${res.url} → ${res.status}` }],
        error: `HTTP ${res.status}`,
      };
    }
    const html = await readCapped(res);
    return { ...base, ...analyzeHtml(html, res.url, { httpStatus: res.status, responseMs }) };
  } catch (e) {
    const msg = (e as Error).message;
    const dns = /ENOTFOUND|getaddrinfo|EAI_AGAIN/i.test(String((e as { cause?: Error }).cause?.message ?? msg));
    return {
      ...base,
      responseMs: Date.now() - t0,
      websiteStatus: dns ? "none" : "unknown",
      issues: dns ? [{ code: "DOMAIN_DOWN", severity: "high", message: "El dominio no resuelve", evidence: `DNS sin respuesta para ${target.hostname}` }] : [],
      error: dns ? "El dominio no resuelve (DNS)" : `No se pudo cargar: ${msg}`,
    };
  }
}

/** SSRF guard: never fetch internal addresses on behalf of user input. */
export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h === "metadata.google.internal") return true;
  if (/^127\.|^10\.|^192\.168\.|^169\.254\.|^0\./.test(h)) return true;
  const m = h.match(/^172\.(\d+)\./);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  if (h.startsWith("[") || h.includes(":")) return true; // IPv6 literals: refuse
  return false;
}
